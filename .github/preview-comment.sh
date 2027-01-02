#!/usr/bin/env bash
# Says on the pull request how its preview is doing, in one comment that gets new words each time.
# In the environment: STATE and NAME from .github/preview.js, PULL (its number), COMMIT, and RUN (the log).
# STATE can also be "failed" if the preview didn't get online, and "stuck" if it couldn't be removed.
# Never put a preview's address here: it gives away the live one, and this is public.
set -euo pipefail

# Someone can type anything to remove a preview by hand. .github/preview.js already says what's wrong then.
[[ $PULL =~ ^[1-9][0-9]*$ ]] || exit 0

mark='<!-- preview -->'
readme="https://github.com/$GITHUB_REPOSITORY"

# Only our own: anyone can write a comment with the same mark.
problem=$(mktemp)
if ! comments=$(gh api --paginate "repos/$GITHUB_REPOSITORY/issues/$PULL/comments?per_page=100" --jq '
  .[] | select(.user.login == "github-actions[bot]" and (.body | startswith("<!-- preview -->"))) | "\(.id) \(.body | gsub("\\s+"; " "))"' 2> "$problem"); then
  cat "$problem" >&2
  # Someone removed a preview by hand with a number that no pull request has. Then there's nothing to say.
  [[ $STATE == removed ]] && grep -q 'HTTP 404' "$problem" && exit 0
  exit 1
fi
read -r id old <<< "$comments" || true

# The only place that says where a preview is.
where() {
  printf '%s\n\n```\n%s\n```' 'Open the live app, and in its address replace `boardmania`, the part before the first dot, with:' "$1"
}
# An earlier push may still be online.
before=
if [[ ${old:-} =~ pr-[0-9]+-boardmania-preview ]]; then
  before="

The one from before may still work. $(where "${BASH_REMATCH[0]}")"
fi

case $STATE in
  online)
    text="**You can try this pull request** in a preview, now with ${COMMIT:0:7}. $(where "$NAME")

Only use made-up games and photos. All previews share their test records, so those can change or disappear. The preview goes away when the pull request closes." ;;
  migration)
    text="**There’s no preview of ${COMMIT:0:7}, because it changes files in \`migrations\`.** All previews share one test database, and its tables only change after a merge. To try this one, [give the branch a database of its own]($readme#preview-a-change-to-the-tables).$before" ;;
  removed)
    text='The preview is gone. Reopening this pull request, or pushing to it while it’s open, makes a new one.' ;;
  stuck)
    text="**The preview couldn’t be removed.** [The log]($RUN) says why. Once that’s solved, [remove it by hand]($readme#remove-a-preview-by-hand)." ;;
  *)
    text="**The preview of ${COMMIT:0:7} didn’t work.** [The log]($RUN) says why.$before" ;;
esac

if [[ -n ${id:-} ]]; then
  gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/comments/$id" -f body="$mark
$text" --silent
elif [[ $STATE != removed ]]; then
  gh api "repos/$GITHUB_REPOSITORY/issues/$PULL/comments" -f body="$mark
$text" --silent
fi
