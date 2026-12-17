#!/usr/bin/env bash
# Stage the immediate parent's verified runtime for a deployment-only push.
# Any unavailable input or failed check makes the workflow build from source.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$GITHUB_EVENT_NAME" == push && "$GITHUB_REF" == refs/heads/main ]]
parent=$(git rev-parse HEAD^)
[[ "$parent" == "$PUSH_BEFORE" && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
git diff --quiet "$parent" HEAD -- . ':!scripts/pull-release.sh' ':!scripts/test-pull-release.sh' ':!docs/operations/deployment.md'

repo="repos/$GITHUB_REPOSITORY"
run=$(gh api "$repo/actions/workflows/ci-cd.yml/runs?branch=main&head_sha=$parent&status=success&per_page=1" \
  --jq '.workflow_runs[0] | [.id,.run_attempt] | @tsv')
read -r id attempt <<< "$run"
[[ "$id" =~ ^[0-9]+$ && "$attempt" =~ ^[0-9]+$ ]]
# A superseded run can be green even though it never deployed.
[[ "$(gh api "$repo/actions/runs/$id/jobs" --jq '.jobs[] | select(.name=="deploy") | .conclusion')" == success ]]
tag="build-$parent-$id-$attempt"
file=mindray-linux-amd64.tar.gz
digest=$(gh api "$repo/releases/tags/$tag" --jq '.assets[] | select(.name=="mindray-linux-amd64.tar.gz") | .digest')
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
gh release download "$tag" --repo "$GITHUB_REPOSITORY" --pattern "$file" --dir "$dir"
echo "${digest#sha256:}  $dir/$file" | sha256sum -c -
gzip -dc "$dir/$file" > "$dir/runtime.tar"
[[ "$(tar -xOf "$dir/runtime.tar" REVISION)" == "$parent" ]]
source_sha=$(tar -xOf "$dir/runtime.tar" BUILD_REVISION)
[[ "$source_sha" =~ ^[0-9a-f]{40}$ ]]
tar --delete -f "$dir/runtime.tar" REVISION
mv "$dir/runtime.tar" runtime.tar
echo "Reusing $tag built from $source_sha"
