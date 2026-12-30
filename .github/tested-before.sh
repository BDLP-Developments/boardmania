#!/usr/bin/env bash
# Did exactly this code pass the screen tests already? Prints true or false.
# A pull request is tested as it would be once merged. If main didn't move meanwhile, that's the same code
# as on main now, down to the last letter. So test.yml leaves a note, named after everything in the code
# (git calls that its tree), and this looks for that note. GitHub throws it away after a week.
# If anything can't be worked out, the answer is false and the screens are tested.
set -euo pipefail

tested=false
tree=$(git rev-parse 'HEAD^{tree}')
# Only notes from this repository: anyone can change the tests in a copy of their own.
notes=$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=screens-passed-$tree&per_page=30" --jq '.artifacts[] | select(.expired == false and .workflow_run.head_repository_id == .workflow_run.repository_id) | .workflow_run.id') || notes=
while read -r run; do
  [[ -n $run ]] || break
  workflow=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run" --jq '"\(.event) \(.path)"') || continue
  [[ $workflow == 'pull_request .github/workflows/test.yml' ]] || continue
  screens=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run/jobs?per_page=100" --jq '.jobs[] | select(.name == "screens") | .conclusion') || continue
  if [[ $screens == success ]]; then
    tested=true
    break
  fi
done <<< "$notes"
echo "$tested"
