#!/usr/bin/env bash
# Exercise component selection and integrity checks without a network or live deployment.
set -euo pipefail
cd "$(dirname "$0")/.."
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
mkdir -p "$fixture"/{bin,scripts,web/.next,apps/frontend/app,apps/backend/internal,apps/backend/migrations,docs}
cp scripts/reuse-release.sh "$fixture/scripts/"
cd "$fixture"
git init -q -b main
git config user.email test@example.invalid
git config user.name Test
git add scripts
git commit -qm initial
base=$(git rev-parse HEAD)
echo "$base" > REVISION
echo "$base" > BASE_REVISION
echo "$base" > BUILD_REVISION
echo "$base" > API_REVISION
echo full > DEPLOY_MODE
echo app > mindray
echo web > web/server.js
echo id > web/.next/BUILD_ID
tar -czf asset.tgz REVISION BASE_REVISION BUILD_REVISION API_REVISION DEPLOY_MODE mindray web
export FIXTURE="$fixture" PATH="$fixture/bin:$PATH" GITHUB_OUTPUT="$fixture/output"
export GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main GITHUB_REPOSITORY=test/repo
cat > bin/gh <<'GH'
#!/usr/bin/env bash
case "$*" in
  *releases/latest)
    printf '{"tag_name":"build-%s-123-1","assets":[{"name":"mindray-linux-amd64.tar.gz","digest":"sha256:%s"}]}\n' \
      "$(cat REVISION)" "$(sha256sum asset.tgz | cut -d' ' -f1)" ;;
  *jobs*) echo "${DEPLOY:-success}" ;;
  *attempts/1) printf '{"head_sha":"%s","head_branch":"main","path":".github/workflows/ci-cd.yml","conclusion":"success"}\n' "$(cat REVISION)" ;;
  'release download '*)
    echo download >> downloads
    cp "$FIXTURE/asset.tgz" "${!#}/mindray-linux-amd64.tar.gz"
    if [[ "${BAD:-}" == 1 ]]; then echo bad >> "${!#}/mindray-linux-amd64.tar.gz"; fi ;;
  *) exit 1 ;;
esac
GH
chmod +x bin/gh
change() {
  git switch -q --detach "$base"
  for f in "$@"; do mkdir -p "$(dirname "$f")"; echo update > "$f"; git add "$f"; done
  git commit -qm change
  GITHUB_SHA=$(git rev-parse HEAD)
  export GITHUB_SHA
  : > "$GITHUB_OUTPUT"
}
reject() { if bash scripts/reuse-release.sh >/dev/null 2>&1; then exit 1; fi; }
change scripts/pull-release.sh docs/guide.md
DEPLOY=skipped reject
GITHUB_EVENT_NAME=workflow_dispatch reject
bash scripts/reuse-release.sh
grep -qx mode=verify output
[[ ! -e downloads ]]
change apps/frontend/app/page.tsx
BAD=1 reject
mv mindray original
bash scripts/reuse-release.sh
grep -qx mode=web output
grep -qx "api_sha=$base" output
cmp original mindray
change apps/backend/internal/app.go
bash scripts/reuse-release.sh
grep -qx mode=api output
[[ "$(tar -xOf runtime.tar BUILD_REVISION)" == "$base" ]]
if tar -tf runtime.tar | grep -E '^(mindray|REVISION|BASE_REVISION|API_REVISION|DEPLOY_MODE)$'; then exit 1; fi
change apps/frontend/app/page.tsx apps/backend/internal/app.go
reject
for path in apps/backend/migrations/047.sql apps/frontend/package-lock.json apps/backend/go.mod scripts/package-release.sh; do
  change "$path"
  reject
done
echo 'Release reuse checks passed'
