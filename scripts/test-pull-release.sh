#!/usr/bin/env bash
# Exercise the ECS script with synthetic files, real Compose validation and no network or live service changes.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/test-release-routes.py
testdir=$(mktemp -d)
trap 'rm -rf "$testdir"' EXIT
export MINDRAY_REMOTE_DIR="$testdir/ecs"
mkdir -p "$testdir"/{bin,ecs/deploy,bundle/web/.next,bundle/scripts,bundle/apps/backend/migrations}
cp deploy/docker-compose.ecs.yml "$testdir/ecs/deploy"
touch "$testdir/ecs/deploy/.env"
REAL_DOCKER=$(command -v docker)
export REAL_DOCKER
unset MINDRAY_RELEASE_PROXY
mkdir -p "$MINDRAY_REMOTE_DIR/.artifacts"
echo http://proxy.invalid:7890 > "$MINDRAY_REMOTE_DIR/.artifacts/release-proxy"
export TESTROOT="$testdir"
export PATH="$testdir/bin:$PATH"
cat > "$testdir/bin/docker" <<'DOCKER'
#!/usr/bin/env bash
case "$*" in
 *config_files*)
   base="$MINDRAY_REMOTE_DIR/deploy/docker-compose.ecs.yml"
   if [[ -L "$MINDRAY_REMOTE_DIR/.artifacts/releases/current" ]]; then
     base="$base,$(readlink "$MINDRAY_REMOTE_DIR/.artifacts/releases/current")/override.yml"
   fi
   echo "$base" ;;
 *com.docker.compose.project*) echo deploy ;;
 *Config.Image*) echo 'example:local' ;;
 'cp mindray-api:/app/etc '*) mkdir "$3"; echo config > "$3/mindray-api.yaml" ;;
 'cp mindray-api:/app/mindray '*) cp mindray "$3" ;;
 'cp mindray-web:/app '*) cp -r "$TESTROOT/bundle/web" "$3" ;;
 *Mounts*) cat "$TESTROOT/live" 2>/dev/null || true ;;
 *inspect*) printf 'sha256:%064d\n' 1 ;;
 'image tag example:local '*) exit 0 ;;
 'compose '*config*)
   for arg in "$@"; do
     if [[ "$arg" == */override.yml && ! -d "${arg%/*}/web/.next/cache" ]]; then
       echo "Missing cache mount point for $arg" >&2
       exit 1
     fi
   done
   "$REAL_DOCKER" "$@";;
 'compose '*up*) echo "$*" >> "$TESTROOT/switches";;
 'exec mindray-db'*) printf '%s\n' "${DB_VERSIONS:-1 3}" | tr ' ' '\n';;
 'exec mindray-api'*) sha256sum mindray;;
 'exec mindray-web'*) cat web/.next/BUILD_ID;;
 *) exit 1;;
esac
DOCKER
cat > "$testdir/bin/curl" <<'CURL'
#!/usr/bin/env bash
case "$*" in
  *releases/download*)
    [[ "$https_proxy" == "${MINDRAY_RELEASE_PROXY:-http://proxy.invalid:7890}" ]] || exit 1
    [[ -z "${INTERRUPT:-}" ]] || exit 56
    if [[ "$*" == *"--range"* ]]; then
      printf 'Content-Range: bytes 0-262143/48523193\r\n\r\n206 262144 0.1 0.2'
    else
      cp "$TESTROOT/test.tar.gz" mindray-linux-amd64.tar.gz
    fi ;;
  *profile) echo 401;;
  *) echo 200;;
esac
CURL
chmod +x "$testdir"/bin/*
rev=$(git rev-parse HEAD)
echo "$rev" > "$testdir/bundle/REVISION"
echo "$rev" > "$testdir/bundle/BASE_REVISION"
echo "$rev" > "$testdir/bundle/API_REVISION"
echo full > "$testdir/bundle/DEPLOY_MODE"
touch "$testdir/bundle/apps/backend/migrations/"{001_a,003_b}.sql
build=$(printf '%040d' 1)
echo "$build" > "$testdir/bundle/BUILD_REVISION"
echo ok > "$testdir/bundle/web/server.js"
echo v1 > "$testdir/bundle/web/.next/BUILD_ID"
touch "$testdir/bundle/"{mindray,goose}
chmod +x "$testdir/bundle/"{mindray,goose}
cat > "$testdir/bundle/scripts/goose-up.sh" <<'MIGRATION'
echo migration >> "$TESTROOT/migrations"
exit "${MIGRATE:-0}"
MIGRATION
tar -C "$testdir/bundle" -czf "$testdir/test.tar.gz" .
digest=$(sha256sum "$testdir/test.tar.gz"|cut -d' ' -f1)
bash scripts/ecs-release.sh --render > "$testdir/pull-release.sh"
run() { bash -s -- owner/repo "build-$rev-123-1" "$@" < "$testdir/pull-release.sh"; }
result=0
MINDRAY_RELEASE_PROXY=http://override.invalid:7890 INTERRUPT=1 run "$digest" > "$testdir/interrupted" || result=$?
[[ "$result" == 42 && ! -e "$testdir/switches" ]]
grep -Eq '^\[timing\] proxy-download [0-9]+ms status=42$' "$testdir/interrupted"
grep -Fq "ECS routes unavailable." "$testdir/interrupted"
if grep -q 'override.invalid' "$testdir/interrupted"; then exit 1; fi
upload=$(mktemp /tmp/mindray-release.XXXXXXXXXXXX)
cp "$testdir/test.tar.gz" "$upload"
run "$digest" "$upload" | tee "$testdir/verified"
grep -Eq "^Verified $rev .* Build=$build$" "$testdir/verified"
current="$testdir/ecs/.artifacts/releases/current"
old=$(readlink "$current")
grep -q 'accept-upload .*status=0' "$old/deploy/timings.log"
run "$digest" --verify-only
if run "$(printf '%064d' 0)" --verify-only; then exit 1; fi
if DB_VERSIONS=3 run "$digest" --verify-only; then exit 1; fi
if run "$(printf '%064d' 0)"; then exit 1; fi
if DB_VERSIONS=3 MIGRATE=2 run "$digest"; then exit 1; fi
upload=$(mktemp /tmp/mindray-release.XXXXXXXXXXXX)
echo malformed > "$testdir/bundle/BUILD_REVISION"
tar -C "$testdir/bundle" -czf "$upload" .
if run "$(sha256sum "$upload" | cut -d' ' -f1)" "$upload"; then exit 1; fi
[[ $(wc -l < "$testdir/switches") == 1 ]]
# Simulate a previous deployment created before cache mount points were prepared.
rmdir "$old/web/.next/cache"
sed -i 's/echo 200/echo 500/' "$testdir/bin/curl"
echo 'echo "$1" >> "$TESTROOT/delays"' > "$testdir/bin/sleep"
chmod +x "$testdir/bin/sleep"
if run "$digest" > "$testdir/rollback"; then exit 1; fi
[[ $(wc -l < "$testdir/delays") == 27 && $(sort -u "$testdir/delays") == 1 ]]
for phase in proxy-download checksum extract configure migrations recreate rollback; do
  grep -Eq "^\\[timing\\] $phase [0-9]+ms status=0$" "$testdir/rollback"
done
grep -q 'verify .*status=1' "$testdir/rollback"
[[ "$(readlink "$current")" == "$old" && $(wc -l < "$testdir/switches") == 3 ]]
tail -1 "$testdir/switches" | grep -F "$old/override.yml"
# Repeated single-service upgrades must keep older live mounts on disk.
echo "$old/mindray" > "$testdir/live"
echo "$build" > "$testdir/bundle/BUILD_REVISION"
sed -i 's/echo 500/echo 200/' "$testdir/bin/curl"
deploy_mode() {
  echo "$1" > "$testdir/bundle/DEPLOY_MODE"
  tar -C "$testdir/bundle" -czf "$testdir/test.tar.gz" .
  run "$(sha256sum "$testdir/test.tar.gz" | cut -d' ' -f1)" > "$testdir/deployed"
  tail -1 "$testdir/switches" | grep -q "force-recreate $2$"
}
before=$(wc -l < "$testdir/migrations")
deploy_mode web web
deploy_mode web web
[[ -s "$old/override.yml" ]]
deploy_mode api api
# On failed API verification, restore only the API from the last active override.
last=$(readlink "$current")
sed -i 's/echo 200/echo 500/' "$testdir/bin/curl"
if run "$(sha256sum "$testdir/test.tar.gz" | cut -d' ' -f1)" > "$testdir/api-rollback"; then exit 1; fi
[[ "$(readlink "$current")" == "$last" ]]
[[ $(tail -2 "$testdir/switches" | grep -c 'force-recreate api$') == 2 ]]
tail -1 "$testdir/switches" | grep -Fq "$last/override.yml"
sed -i 's/echo 500/echo 200/' "$testdir/bin/curl"
[[ $(wc -l < "$testdir/migrations") == "$before" ]]
DB_VERSIONS=3 deploy_mode full 'api web'
[[ $(wc -l < "$testdir/migrations") == $((before+1)) ]]
echo changed >> "$testdir/bundle/apps/backend/migrations/003_b.sql"
deploy_mode full 'api web'
[[ $(wc -l < "$testdir/migrations") == $((before+2)) ]]
deploy_mode force 'api web'
[[ $(wc -l < "$testdir/migrations") == $((before+3)) ]]
echo changed >> "$testdir/bundle/mindray"
deploy_mode web 'api web'
echo 'Deployment checks passed'
