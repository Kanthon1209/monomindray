#!/usr/bin/env bash
# Run on the existing ECS host via SSH. Arguments: owner/repo, release tag, trusted SHA-256.
# Reuse local runtime images, configuration, Compose project, database and proxy.
set -euo pipefail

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
project=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' mindray-api)
[[ -n "$project" && "$project" != '<no value>' ]]
# Reuse the running project's Compose files, including any ECS overrides.
files=$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' mindray-api)
IFS=, read -ra configs <<< "$files"
compose=(docker compose -p "$project" --env-file "$envfile")
previous=()
base_files=0
for config in "${configs[@]}"; do
  [[ -f "$config" ]] || { echo "Missing active Compose file: $config" >&2; exit 1; }
  if [[ "$config" == "$releases"/build-*/override.yml || "$config" == "$releases"/original.????????/override.yml ]]; then
    old=$(dirname "$config")
    previous=(-f "$config")
  else
    compose+=(-f "$config")
    base_files=$((base_files+1))
  fi
done
(( base_files > 0 )) || { echo 'No base Compose file found' >&2; exit 1; }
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
switched=false
restart() {
  "${compose[@]}" "$@" up -d --no-build --pull never --no-deps --force-recreate api web
}
cleanup() {
  result=$?
  if (( result != 0 )); then
    if [[ "$switched" == true ]]; then
      echo 'Deployment failed. Restoring previous application mounts. Database changes are retained.' >&2
      restart "${previous[@]}" || { echo 'Application rollback failed' >&2; exit 1; }
    fi
    rm -rf -- "$stage"
  fi
  exit "$result"
}
trap cleanup EXIT
cd "$stage"
file=mindray-linux-amd64.tar.gz
if [[ -n "${4:-}" ]]; then
  [[ "$4" =~ ^/tmp/mindray-release\.[[:alnum:]]{12}$ && -f "$4" && ! -L "$4" ]]
  mv "$4" "$file"
else
  # Non-interactive SSH sessions may not inherit the proxy used on ECS.
  # Keep proxy credentials out of command arguments, logs and container env.
  proxy=${MINDRAY_RELEASE_PROXY:-${https_proxy:-${HTTPS_PROXY:-${all_proxy:-${ALL_PROXY:-}}}}}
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
  https_proxy="$proxy" curl --proto '=https' --proto-redir '=https' -fsL --connect-timeout 10 --max-time 35 \
    "https://github.com/$repo/releases/download/$tag/$file" -o "$file" || {
      echo "Proxy download failed (curl $?)."
      exit 42
    }
  unset proxy
fi
echo "$digest  $file" | sha256sum -c -
tar -xzf "$file" --no-same-owner
rm "$file"
[[ "$(cat REVISION)" == "$revision" && -x mindray && -x goose && -s web/server.js && -s web/.next/BUILD_ID ]]
mkdir deploy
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
GOOSE_BIN="$stage/goose" bash scripts/goose-up.sh up
switched=true
restart -f "$stage/override.yml"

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
api_hash=$(sha256sum mindray | cut -d' ' -f1)
web_id=$(cat web/.next/BUILD_ID)
for attempt in {1..10}; do
  if verify; then
    ln -s "$stage" "$stage/current-link"
    mv -Tf "$stage/current-link" "$releases/current"
    echo "Verified $revision API=$api_hash Web=$web_id"
    break
  fi
  if (( attempt == 10 )); then exit 1; fi
  sleep 3
done
trap - EXIT
# Retain the active and previous application bundles, including rollback files.
for dir in "$releases"/build-*.???????? "$releases"/original.????????; do
  if [[ -f "$dir/override.yml" && "$dir" != "$stage" && "$dir" != "${old:-}" ]]; then
    rm -rf -- "$dir"
  fi
done
