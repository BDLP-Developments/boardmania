#!/usr/bin/env bash
# Can this change skip the slow checks and the deploy? Prints true or false.
# Only if its title says docs or chore, and every file changed since the commit in $1 is safe to skip.
# Anything not listed as safe gets tested, so a new kind of file does too.
# The title comes from outside: it's in TITLE, never in the script, and never printed.
set -euo pipefail

skippable='^(docs|chore)(\([^()[:space:]]+\))?!?: '
safe='^([^/]+\.md|docs/.+|\.github/[^/]+\.md|\.github/ISSUE_TEMPLATE/.+)$'

if ! [[ ${TITLE:-} =~ $skippable ]]; then
  echo false
  exit
fi

# Without renames, a moved file counts in both its old place and its new one.
files=$(git diff --name-only --no-renames "$1" HEAD)
while IFS= read -r file; do
  if ! [[ $file =~ $safe ]]; then
    echo false
    exit
  fi
done <<< "$files"
echo true
