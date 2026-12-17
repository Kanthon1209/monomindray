#!/usr/bin/env bash
# Run on the existing ECS host via SSH. Arguments: owner/repo, release tag, trusted SHA-256.
# Reuse local runtime images, configuration, Compose project, database and proxy.
set -euo pipefail

phase=prepare
started=$(date +%s%3N)
timings=()
next_phase() {
  local now line
  now=$(date +%s%3N)
  line="[timing] $phase $((now - started))ms status=${2:-0}"
  echo "$line"
  timings+=("$line")
  phase=$1
  started=$now
}

repo=${1:?owner/repo}
tag=${2:?release tag}
digest=${3:?archive SHA-256}
[[ "$repo" =~ ^[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+$ ]]
[[ "$tag" =~ ^build-([0-9a-f]{40})-[0-9]+-[0-9]+$ ]]
revision=${BASH_REMATCH[1]}
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]

root=${MINDRAY_REMOTE_DIR:-/home/kanthon/mindray}
host=${MINDRAY_SITE_HOST:-www.mindcollect.xyz}
envfile="$root/deploy/.env"
releases="$root/.artifacts/releases"
[[ -f "$envfile" && "$(uname -m)" == x86_64 ]] || {
  echo 'Expected existing Linux amd64 ECS deployment with Compose and deploy/.env' >&2
  exit 1
}
mkdir -p "$releases"
exec 9>"$releases/deploy.lock"
flock -w 300 9
# Compare the complete applied set, so a missing intermediate version is not hidden by max().
schema_current() {
  local path expected actual
  local versions=()
  for path in apps/backend/migrations/*.sql; do
    [[ ${path##*/} =~ ^([0-9]+)_.+\.sql$ ]] || return 1
    versions+=("$((10#${BASH_REMATCH[1]}))")
  done
  expected=$(printf '%s\n' "${versions[@]}" | sort -n) || return 1
  actual=$(docker exec mindray-db sh -ec '
    exec psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
      -c "SELECT version_id FROM goose_db_version WHERE is_applied AND version_id > 0 ORDER BY version_id"
  ') || return 1
  [[ -n "$expected" && "$actual" == "$expected" ]]
}
check_route() {
  local code
  code=$(curl --noproxy "$host" --resolve "$host:443:127.0.0.1" -sS --max-time 5 -o /dev/null -w '%{http_code}' "https://$host$1") || return 1
  echo "$1 $code"
  [[ "$code" == "$2" ]]
}
verify() {
  local actual
  actual=$(docker exec mindray-api sha256sum /app/mindray) || return 1
  [[ "${actual%% *}" == "$api_hash" ]] || return 1
  [[ "$(docker exec mindray-web cat /app/.next/BUILD_ID)" == "$web_id" ]] || return 1
  check_route /login 200 && check_route /dashboard 200 && check_route /api/v1/user/profile 401
}

if [[ "${4:-}" == --verify-only ]]; then
  cd "$releases/current"
  [[ "$(cat REVISION)" == "$revision" && "$(cat deploy/archive.sha256)" == "$digest" ]]
  api_hash=$(sha256sum mindray | cut -d' ' -f1)
  web_id=$(cat web/.next/BUILD_ID)
  schema_current
  verify
  echo "Verified active release $revision without redeploying"
  exit 0
fi

project=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' mindray-api)
[[ -n "$project" && "$project" != '<no value>' ]]
# Reuse the running project's Compose files, including any ECS overrides.
files=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' mindray-api)
IFS=, read -ra configs <<< "$files"
compose=(docker compose -p "$project" --env-file "$envfile")
previous=()
base_files=0
for config in "${configs[@]}"; do
  if [[ "$config" == "$releases"/build-*/override.yml || "$config" == "$releases"/original.????????/override.yml ]]; then
    old=$(dirname "$config")
    previous=(-f "$config")
  else
    [[ -f "$config" ]] || { echo "Missing active Compose file: $config" >&2; exit 1; }
    compose+=(-f "$config")
    base_files=$((base_files+1))
  fi
done
(( base_files > 0 )) || { echo 'No base Compose file found' >&2; exit 1; }
# With selective restarts, the API label can point to an older release.
# The active bundle always contains a complete rollback Compose override.
active=$(readlink -f "$releases/current" || true)
if [[ "$active" == "$releases"/build-* && -f "$active/override.yml" ]]; then
  old=$active
  previous=(-f "$old/override.yml")
fi
if (( ${#previous[@]} )); then test -f "$old/override.yml"; fi
declare -A runtime
for service in api web; do
  container="mindray-$service"
  [[ "$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' "$container")" == "$project" ]]
  # With containerd the container image ID may differ from the tagged manifest.
  ref=$(docker inspect -f '{{.Config.Image}}' "$container")
  if ! docker image inspect "$ref" >/dev/null 2>&1; then
    ref="$container:local"
  fi
  image=$(docker image inspect -f '{{.Id}}' "$ref")
  [[ "$image" =~ ^sha256:[0-9a-f]{64}$ ]]
  runtime[$service]="$container:runtime-${image:7:12}"
  if [[ "$ref" != "${runtime[$service]}" ]]; then
    docker image tag "$ref" "${runtime[$service]}"
  fi
  echo "Reusing $container runtime ${image:7:12}"
done

stage=$(mktemp -d "$releases/$tag.XXXXXXXX")
services=(api web)
switched=false
restart() {
  "${compose[@]}" "$@" up -d --no-build --pull never --no-deps --force-recreate "${services[@]}"
}
cleanup() {
  result=$?
  if (( result != 0 )); then
    next_phase rollback "$result"
    if [[ "$switched" == true ]]; then
      echo 'Deployment failed. Restoring previous application mounts. Database changes are retained.' >&2
      restart "${previous[@]}" || { next_phase done "$?"; echo 'Application rollback failed' >&2; exit 1; }
      next_phase done
    fi
    rm -rf -- "$stage"
  fi
  exit "$result"
}
trap cleanup EXIT
cd "$stage"
file=mindray-linux-amd64.tar.gz
if [[ -n "${4:-}" ]]; then
  next_phase accept-upload
  [[ "$4" =~ ^/tmp/mindray-release\.[[:alnum:]]{12}$ && -f "$4" && ! -L "$4" ]]
  mv "$4" "$file"
else
  # Non-interactive SSH sessions may not inherit the proxy used on ECS.
  # Keep proxy credentials out of command arguments, logs and container env.
  next_phase proxy-config
  proxy=${MINDRAY_RELEASE_PROXY:-}
  if [[ -z "$proxy" && -r "$root/.artifacts/release-proxy" ]]; then
    proxy=$(<"$root/.artifacts/release-proxy")
  fi
  proxy=${proxy:-${https_proxy:-${HTTPS_PROXY:-${all_proxy:-${ALL_PROXY:-}}}}}
  if [[ -z "$proxy" ]]; then
    # shellcheck disable=SC2016
    proxy=$(bash -lc 'printf "%s\n" "${MINDRAY_RELEASE_PROXY:-${https_proxy:-${HTTPS_PROXY:-${all_proxy:-${ALL_PROXY:-${http_proxy:-${HTTP_PROXY:-}}}}}}}"' \
      </dev/null 2>/dev/null | tail -1 || true)
  fi
  if [[ -z "$proxy" ]]; then
    proxy=$(git -C "$root" config --get-urlmatch http.proxy https://github.com/ 2>/dev/null || true)
  fi
  if [[ -z "$proxy" ]]; then
    proxy=$(docker info --format '{{or .HTTPSProxy .HTTPProxy}}' 2>/dev/null || true)
  fi
  if [[ -z "$proxy" ]]; then
    echo 'No ECS proxy configured. Requesting SSH delivery.'
    exit 42
  fi
  echo "Pulling $tag via configured ECS proxy"
  next_phase proxy-download
  https_proxy="$proxy" curl --proto '=https' --proto-redir '=https' -fsL --connect-timeout 10 --max-time 35 \
    "https://github.com/$repo/releases/download/$tag/$file" -o "$file" || {
      echo "Proxy download failed (curl $?)."
      exit 42
    }
  unset proxy
fi
next_phase checksum
echo "$digest  $file" | sha256sum -c -
next_phase extract
tar -xzf "$file" --no-same-owner
rm "$file"
[[ "$(cat REVISION)" == "$revision" && -x mindray && -x goose && -s web/server.js && -s web/.next/BUILD_ID ]]
# A deployment-only release retains the commit used to compile both applications.
build_revision=$(cat BUILD_REVISION)
[[ "$build_revision" =~ ^[0-9a-f]{40}$ ]] || { echo 'Invalid application revision' >&2; exit 1; }
mode=$(cat DEPLOY_MODE)
base=$(cat BASE_REVISION)
api_revision=$(cat API_REVISION)
[[ "$mode" =~ ^(api|web|full|force)$ && "$base" =~ ^[0-9a-f]{40}$ && "$api_revision" =~ ^[0-9a-f]{40}$ ]]
next_phase configure
mkdir deploy
echo "$digest" > deploy/archive.sha256
ln -s "$envfile" deploy/.env
# Keep the effective API config only on the server. The base runtime tag may
# have been updated independently of the container serving production.
docker cp mindray-api:/app/etc "$stage/etc"
test -s "$stage/etc/mindray-api.yaml"
write_override() {
  local bundle=$1
  cat > "$bundle/override.yml" <<YAML
services:
  api:
    image: "${runtime[api]}"
    volumes:
      - "$bundle/mindray:/app/mindray:ro"
      - "$bundle/etc:/app/etc:ro"
  web:
    image: "${runtime[web]}"
    volumes:
      - "$bundle/web:/app:ro"
    tmpfs:
      - /app/.next/cache
YAML
}
write_override "$stage"
if (( ${#previous[@]} == 0 )); then
  # First deployment: snapshot what is running even if a local tag moved.
  old=$(mktemp -d "$releases/original.XXXXXXXX")
  cp -a "$stage/etc" "$old/etc"
  docker cp mindray-api:/app/mindray "$old/mindray"
  docker cp mindray-web:/app "$old/web"
  [[ -x "$old/mindray" && -s "$old/web/server.js" ]]
  write_override "$old"
  previous=(-f "$old/override.yml")
fi
# Docker cannot create the tmpfs mount point under a read-only /app.
# Prepare both bundles before migrations or any container replacement.
mkdir -p "$stage/web/.next/cache" "$old/web/.next/cache"
"${compose[@]}" "${previous[@]}" config --quiet
"${compose[@]}" -f "$stage/override.yml" config --quiet
# Reuse a live service only when the new bundle and the running service agree.
# On drift or a different deployment base, the archive supports a full switch.
api_hash=$(sha256sum mindray | cut -d' ' -f1)
web_id=$(cat web/.next/BUILD_ID)
if [[ "$old" == "$active" && -f "$old/REVISION" && "$(cat "$old/REVISION")" == "$base" ]]; then
  if [[ "$mode" == web ]] && cmp -s "$old/mindray" mindray &&
     [[ "$(docker exec mindray-api sha256sum /app/mindray | cut -d' ' -f1)" == "$api_hash" ]]; then
    services=(web)
  elif [[ "$mode" == api ]] && diff -qr --no-dereference "$old/web" web >/dev/null &&
       [[ "$(docker exec mindray-web cat /app/.next/BUILD_ID)" == "$web_id" ]]; then
    services=(api)
  fi
fi
echo "Recreating ${services[*]}"
next_phase migrations
if [[ "$mode" != force && "$old" == "$active" && -d "$old/apps/backend/migrations" ]] &&
   diff -qr --no-dereference "$old/apps/backend/migrations" apps/backend/migrations >/dev/null &&
   cmp -s "$old/scripts/goose-up.sh" scripts/goose-up.sh && cmp -s "$old/goose" goose && schema_current; then
  echo 'Migration files and applied versions match. Skipping Goose.'
else
  GOOSE_BIN="$stage/goose" bash scripts/goose-up.sh up
fi
next_phase recreate
switched=true
restart -f "$stage/override.yml"
next_phase verify
# Keep the previous 27 seconds of retry delays, checking every second.
for attempt in {1..28}; do
  if verify; then
    next_phase activate
    ln -s "$stage" "$stage/current-link"
    mv -Tf "$stage/current-link" "$releases/current"
    echo "Verified $revision API=$api_hash Web=$web_id APIRevision=$api_revision Build=$build_revision"
    break
  fi
  if (( attempt == 28 )); then exit 1; fi
  sleep 1
done
trap - EXIT
next_phase cleanup
# An untouched container may still bind files from several releases ago.
mounts=$(docker inspect --format '{{range .Mounts}}{{println .Source}}{{end}}' mindray-api mindray-web) || mounts=''
for dir in "$releases"/build-*.???????? "$releases"/original.????????; do
  if [[ -f "$dir/override.yml" && "$dir" != "$stage" && "$dir" != "${old:-}" ]]; then
    [[ -n "$mounts" && "$mounts" != *"$dir/"* ]] || continue
    rm -rf -- "$dir"
  fi
done
next_phase done
printf '%s\n' "${timings[@]}" > "$stage/deploy/timings.log" || echo 'Could not save local timings' >&2
