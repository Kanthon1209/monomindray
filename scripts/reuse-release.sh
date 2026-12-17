#!/usr/bin/env bash
# Plan from the last successful production release, including changes across
# intervening documentation and verification-only commits. Failure means full CI.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$GITHUB_EVENT_NAME" == push && "$GITHUB_REF" == refs/heads/main ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
repo="repos/$GITHUB_REPOSITORY"
release=$(gh api "$repo/releases/latest")
tag=$(jq -er '.tag_name' <<< "$release")
[[ "$tag" =~ ^build-([a-f0-9]{40})-([0-9]+)-([0-9]+)$ ]]
base=${BASH_REMATCH[1]}
run=${BASH_REMATCH[2]}
attempt=${BASH_REMATCH[3]}
git merge-base --is-ancestor "$base" HEAD
[[ "$base" != "$GITHUB_SHA" ]]
# Only application source files are eligible. Shared configuration, contracts,
# migrations, dependencies, packaging and unrecognized paths require a full build.
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
git diff --no-renames --name-only -z "$base" HEAD > "$dir/changes"
mode=verify
while IFS= read -r -d '' path; do
  case "$path" in
    docs/*|specs/*.md|readme.md|README.md|CONTRIBUTING.md|CHANGELOG.md) continue ;;
    scripts/pull-release.sh|scripts/test-pull-release.sh) continue ;;
    apps/frontend/app/*|apps/frontend/features/*|apps/frontend/components/*|apps/frontend/hooks/*|apps/frontend/lib/*|apps/frontend/public/*)
      [[ "$mode" != api ]]; mode=web ;;
    apps/backend/internal/*.go|apps/backend/cmd/*.go|apps/backend/mindray.go)
      [[ "$mode" != web ]]; mode=api ;;
    *) exit 1 ;;
  esac
done < "$dir/changes"
# A superseded workflow can be green without having deployed.
gh api "$repo/actions/runs/$run/attempts/$attempt" | jq -e --arg sha "$base" '
  .head_sha == $sha and .head_branch == "main" and .path == ".github/workflows/ci-cd.yml"
  and .conclusion == "success"' >/dev/null
[[ "$(gh api "$repo/actions/runs/$run/attempts/$attempt/jobs" --jq '.jobs[] | select(.name=="deploy") | .conclusion')" == success ]]
file=mindray-linux-amd64.tar.gz
digest=$(jq -er '.assets[] | select(.name=="mindray-linux-amd64.tar.gz") | .digest' <<< "$release")
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
if [[ "$mode" != verify ]]; then
  gh release download "$tag" --repo "$GITHUB_REPOSITORY" --pattern "$file" --dir "$dir"
  echo "${digest#sha256:}  $dir/$file" | sha256sum -c -
  gzip -dc "$dir/$file" > "$dir/runtime.tar"
  [[ "$(tar -xOf "$dir/runtime.tar" REVISION)" == "$base" ]]
  web_sha=$(tar -xOf "$dir/runtime.tar" BUILD_REVISION)
  api_sha=$(tar -xOf "$dir/runtime.tar" API_REVISION)
  [[ "$api_sha" =~ ^[0-9a-f]{40}$ && "$web_sha" =~ ^[0-9a-f]{40}$ ]]
  if [[ "$mode" == web ]]; then
    tar -xOf "$dir/runtime.tar" mindray > mindray
    test -s mindray
    echo "api_sha=$api_sha" >> "$GITHUB_OUTPUT"
  else
    tar -tf "$dir/runtime.tar" > "$dir/list"
    grep -qx web/.next/BUILD_ID "$dir/list"
    grep -qx web/server.js "$dir/list"
    tar --delete -f "$dir/runtime.tar" mindray REVISION API_REVISION DEPLOY_MODE BASE_REVISION
    mv "$dir/runtime.tar" runtime.tar
  fi
fi
printf 'mode=%s\nbase=%s\ntag=%s\ndigest=%s\n' "$mode" "$base" "$tag" "${digest#sha256:}" >> "$GITHUB_OUTPUT"
echo "Selected $mode using $tag"
