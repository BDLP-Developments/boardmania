#!/usr/bin/env bash
# Did exactly this code pass the screen tests already? Prints true or false.
# A pull request is tested as it would be once merged. If main didn't move meanwhile, that's the same code
# as on main now, down to the last letter. So test.yml leaves a note, named after everything in the code
# (git calls that its tree), and this looks for that note. GitHub throws it away after a week.
# If anything can't be worked out, or a part of GitHub's answer is missing, the answer is false and the
# screens are tested. So every check here asks for a real value: two missing ones are equal as well.
set -euo pipefail

tested=false
tree=$(git rev-parse 'HEAD^{tree}')
export NOTE=screens-passed-$tree
# Only notes from this repository: anyone can change the tests in a copy of their own.
notes=$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$NOTE&per_page=30" --jq '
  .artifacts[] | select(.name == env.NOTE and .expired == false) | .workflow_run
  | select((.id | type) == "number" and (.repository_id | type) == "number" and .head_repository_id == .repository_id) | .id') || notes=
while read -r run; do
  [[ -n $run ]] || break
  # What left the note has to be the checks of a pull request from this repository.
  ours=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run" --jq '
    .event == "pull_request" and .path == ".github/workflows/test.yml"
    and .repository.full_name == env.GITHUB_REPOSITORY and .head_repository.full_name == env.GITHUB_REPOSITORY') || continue
  [[ $ours == true ]] || continue
  screens=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run/jobs?per_page=100" --jq '.jobs[] | select(.name == "screens") | .conclusion') || continue
  if [[ $screens == success ]]; then
    tested=true
    break
  fi
done <<< "$notes"
echo "$tested"
