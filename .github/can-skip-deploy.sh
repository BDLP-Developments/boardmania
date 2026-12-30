#!/usr/bin/env bash
# Can the deploy skip this commit on main? Prints true or false.
# Looks at everything since the last commit that went live, not only at this one. So if an earlier
# deploy failed, or this run took the place of a waiting one, that change goes out now.
# If anything can't be worked out, the answer is false and the deploy runs.
set -euo pipefail

skip=false
runs=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/deploy.yml/runs?branch=main&status=completed&per_page=30" --jq '.workflow_runs[] | "\(.id) \(.event) \(.head_sha)"') || runs=
while read -r id event live; do
  [[ -n $id ]] || break
  deploy=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$id/jobs" --jq '.jobs[] | select(.name == "deploy") | .conclusion') || break
  if [[ $deploy == success ]]; then
    git fetch --quiet --depth=1 origin "$live" || break
    skip=$("$(dirname "$0")/can-skip.sh" "$live") || skip=false
    break
  fi
  # Someone started this one by hand and it never finished. They wanted a deploy, changes or not.
  [[ $event != workflow_dispatch ]] || break
done <<< "$runs"
echo "$skip"
