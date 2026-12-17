#!/usr/bin/env bash
# Package prebuilt application files from a clean Linux checkout for a public Release.
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/.artifacts/release"
mkdir -p "$out"
stage=$(mktemp -d "$out/package.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
web=apps/frontend
api="$PWD/deploy/artifacts/mindray-api"
mkdir -p "$stage/web" "$stage/apps/backend/migrations" "$stage/scripts"
cp -a "$web/.next/standalone/." "$stage/web/"
cp -a "$web/.next/static" "$stage/web/.next/"
cp -a "$web/public" "$stage/web/"
# The runner uses glibc, while the existing node:22-alpine runtime needs musl.
node scripts/prepare-sharp.mjs "$stage/web/node_modules/@img/"

test -s "$stage/web/server.js"
test -s "$stage/web/.next/BUILD_ID"
cp apps/backend/migrations/*.sql "$stage/apps/backend/migrations/"
cp scripts/goose-up.sh "$stage/scripts/"
if find "$stage/web" \( -name '.env*' -o -name '*.pem' -o -name '*.key' -o -name '.npmrc' \) -print -quit | grep -q .; then
  echo 'Refusing to publish a bundle containing configuration or keys' >&2
  exit 1
fi
# Pin the Linux binary from pressly/goose v3.24.3 checksums.txt.
curl -fsSL --retry 3 https://github.com/pressly/goose/releases/download/v3.24.3/goose_linux_x86_64 -o "$stage/goose"
cd "$stage"
echo '93255d4bdb085a75f0ed1b07e5fa743ff09d8c6fa50a526b3949fe0d76f3ef81  goose' | sha256sum -c -
chmod 755 goose
git -C "$out" rev-parse HEAD > BUILD_REVISION
# CI appends the independently built API and deployment revision at publish time.
if [[ "${1:-}" == --web-only ]]; then
  tar -cf "$out/runtime.tar" web apps scripts goose BUILD_REVISION
  exit 0
fi
install -m 755 "$api" mindray
cp BUILD_REVISION REVISION
cp REVISION BASE_REVISION
cp REVISION API_REVISION
echo full > DEPLOY_MODE
file=mindray-linux-amd64.tar.gz
tar -czf "$out/$file" mindray web apps scripts goose BUILD_REVISION API_REVISION BASE_REVISION DEPLOY_MODE REVISION
cd "$out"
sha256sum "$file" > "$file.sha256"
