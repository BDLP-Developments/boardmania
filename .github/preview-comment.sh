#!/usr/bin/env bash
# Says on the pull request how its preview is doing, in one comment that gets new words each time.
# In the environment: STATE and URL from .github/preview.js, PULL (its number), COMMIT, and RUN (the log).
# STATE can also be "failed" if the preview didn't get online, and "stuck" if it couldn't be removed.
set -euo pipefail

# Someone can type anything to remove a preview by hand. .github/preview.js already says what's wrong then.
[[ $PULL =~ ^[1-9][0-9]*$ ]] || exit 0

mark='<!-- preview -->'
by_hand="https://github.com/$GITHUB_REPOSITORY#remove-a-preview-by-hand"

# Only our own: anyone can write a comment with the same mark.
comments=$(gh api --paginate "repos/$GITHUB_REPOSITORY/issues/$PULL/comments?per_page=100" --jq '
  .[] | select(.user.login == "github-actions[bot]" and (.body | startswith("<!-- preview -->"))) | "\(.id) \(.body | gsub("\\s+"; " "))"')
read -r id old <<< "$comments" || true

case $STATE in
  online)
    text="**[Try this pull request]($URL)** in a preview, now with ${COMMIT:0:7}.

It has records of its own, which start empty. Anyone with the link can open and change them, so only use made-up games and photos. It goes away when the pull request closes." ;;
  full)
    text="**There’s no room for a preview of this pull request.** Each one needs a database, and all 10 that Cloudflare’s free plan allows are in use. Close a pull request that’s done, or [remove a preview by hand]($by_hand). Then choose **Re-run all jobs** in [this run]($RUN)." ;;
  removed)
    text='The preview and its records are gone. Reopening this pull request, or pushing to it while it’s open, makes a new one that starts empty.' ;;
  stuck)
    text="**The preview couldn’t be removed.** [The log]($RUN) says why. Once that’s solved, [remove it by hand]($by_hand)." ;;
  *)
    text="**The preview of ${COMMIT:0:7} didn’t work.** [The log]($RUN) says why."
    # An earlier push may still be online.
    if [[ ${old:-} =~ https://[a-z0-9.-]+\.workers\.dev ]]; then
      text+=" [The one from before](${BASH_REMATCH[0]}) may still work."
    fi ;;
esac

if [[ -n ${id:-} ]]; then
  gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/comments/$id" -f body="$mark
$text" --silent
elif [[ $STATE != removed ]]; then
  gh api "repos/$GITHUB_REPOSITORY/issues/$PULL/comments" -f body="$mark
$text" --silent
fi
