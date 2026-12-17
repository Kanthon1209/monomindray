#!/usr/bin/env bash
# Test the reuse gate with a private temporary history and a synthetic Release.
set -euo pipefail
cd "$(dirname "$0")/.."
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
mkdir "$fixture"/{bin,scripts}
cp scripts/reuse-release.sh "$fixture/scripts/"
cd "$fixture"
git init -q -b main
git config user.email test@example.invalid
git config user.name Test
echo app > mindray
git add scripts mindray
git commit -qm initial
export PUSH_BEFORE=$(git rev-parse HEAD)
echo "$PUSH_BEFORE" > REVISION
echo "$PUSH_BEFORE" > BUILD_REVISION
tar -czf asset.tgz REVISION BUILD_REVISION mindray
export FIXTURE="$fixture" PATH="$fixture/bin:$PATH"
export GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main GITHUB_REPOSITORY=test/repo
cat > bin/gh <<'GH'
#!/usr/bin/env bash
case "$*" in
  *workflows/*) printf '123\t1\n' ;;
  *jobs*) echo "${DEPLOY:-success}" ;;
  *releases/tags/*) echo "sha256:$(sha256sum asset.tgz | cut -d' ' -f1)" ;;
  'release download '*)
    cp "$FIXTURE/asset.tgz" "${!#}/mindray-linux-amd64.tar.gz"
    if [[ "${BAD:-}" == 1 ]]; then echo bad >> "${!#}/mindray-linux-amd64.tar.gz"; fi ;;
  *) exit 1 ;;
esac
GH
chmod +x bin/gh
echo update > scripts/pull-release.sh
git add scripts
git commit -qm deploy
export GITHUB_SHA=$(git rev-parse HEAD)
reject() { if bash scripts/reuse-release.sh >/dev/null 2>&1; then exit 1; fi; }
DEPLOY=skipped reject
BAD=1 reject
GITHUB_EVENT_NAME=workflow_dispatch reject
PUSH_BEFORE=$GITHUB_SHA reject
bash scripts/reuse-release.sh
[[ "$(tar -xOf runtime.tar BUILD_REVISION)" == "$PUSH_BEFORE" ]]
[[ "$(tar -xOf runtime.tar mindray)" == app ]]
if tar -tf runtime.tar | grep -qx REVISION; then exit 1; fi
echo change >> mindray
git commit -qam code --amend
GITHUB_SHA=$(git rev-parse HEAD)
reject
echo 'Release reuse checks passed'
