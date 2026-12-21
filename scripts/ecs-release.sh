#!/usr/bin/env bash
# Run from Actions with scoped SSH and Release environment variables.
set -euo pipefail
# Send the route probe and deployment script from the same revision.
if [[ "${1:-}" == --render ]]; then
  echo "release_routes() { python3 - \"\$@\" <<'RELEASE_ROUTES_PY'"
  cat scripts/release-routes.py
  printf '\nRELEASE_ROUTES_PY\n}\n'
  cat scripts/pull-release.sh
  exit 0
fi

head=$(gh api "repos/$GITHUB_REPOSITORY/commits/main" --jq .sha)
if [[ "$head" != "$GITHUB_SHA" ]]; then
  echo "::notice::Newer main commit detected. Skipping obsolete deployment."
  exit 0
fi
: "${SSH_HOST:?Missing SSH_HOST}" "${SSH_USER:?Missing SSH_USER}" "${SSH_PRIVATE_KEY:?Missing SSH_PRIVATE_KEY}"
umask 077
key="$RUNNER_TEMP/deploy_key"
hosts="$RUNNER_TEMP/deploy_hosts"
trap 'rm -f "$key" "$hosts"' EXIT
printf '%s\n' "$SSH_PRIVATE_KEY" | tr -d '\r' > "$key"
check=accept-new
if [[ -n "$SSH_KNOWN_HOSTS" ]]; then
  printf '%s\n' "$SSH_KNOWN_HOSTS" > "$hosts"
  check=yes
else
  echo "::warning::Set SSH_KNOWN_HOSTS to pin the ECS host key."
fi
remote() {
  ssh -i "$key" -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=15 \
    -o ServerAliveInterval=30 -o UserKnownHostsFile="$hosts" -o StrictHostKeyChecking="$check" \
    "$SSH_USER@$SSH_HOST" "$@"
}
payload="$RUNNER_TEMP/pull-release.sh"
bash scripts/ecs-release.sh --render > "$payload"
deploy() {
  remote bash -s -- "$GITHUB_REPOSITORY" "$RELEASE_TAG" "$RELEASE_DIGEST" "$@" < "$payload"
}
if [[ "${1:-}" == --verify-only ]]; then
  deploy --verify-only
  exit 0
fi
result=0
TIMEFORMAT='[timing] initial-deploy %3Rs'
time deploy || result=$?
# Only retry transport errors. A bad checksum or failed migration must stop the job.
if [[ "$result" != 42 ]]; then exit "$result"; fi
echo "::notice::ECS download interrupted. Sending the same Release asset via SSH."
file=mindray-linux-amd64.tar.gz
TIMEFORMAT='[timing] runner-download %3Rs'
time gh release download "$RELEASE_TAG" --repo "$GITHUB_REPOSITORY" --pattern "$file" --dir "$RUNNER_TEMP"
echo "$RELEASE_DIGEST  $RUNNER_TEMP/$file" | sha256sum -c -
upload=$(remote mktemp /tmp/mindray-release.XXXXXXXXXXXX)
[[ "$upload" =~ ^/tmp/mindray-release\.[[:alnum:]]{12}$ ]]
trap 'remote rm -f "$upload" || true; rm -f "$key" "$hosts"' EXIT
TIMEFORMAT='[timing] ssh-upload %3Rs'
size=$(stat -c %s "$RUNNER_TEMP/$file")
echo "Sending $size bytes via SSH (5 minute limit)"
time remote "timeout 300 dd of=$upload bs=64K status=progress" < "$RUNNER_TEMP/$file"
TIMEFORMAT='[timing] fallback-deploy %3Rs'
time deploy "$upload"
