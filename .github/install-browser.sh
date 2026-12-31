#!/usr/bin/env bash
# Installs the browser in $1 and the Ubuntu packages it needs, for the screen tests on GitHub.
# $2 is the folder where screens.yml keeps those packages between runs. If $3 is true, they're in there,
# and nothing has to come from Ubuntu's servers. That matters, as now and then those slow to a crawl.
# If the folder is empty or something in it is wrong, they do come from there. The first try then gets a
# short time limit, and the second one uses another server. If that fails too, this fails.
set -uo pipefail
browser=$1 folder=$2 filled=${3:-}
servers=/etc/apt/apt-mirrors.txt
nearby=$(awk 'NR == 1 { print $1 }' "$servers") others=$(sed 1d "$servers")

# These machines are thrown away afterwards: nobody reads their manuals, and a power cut can't hurt.
sudo rm -f /var/lib/man-db/auto-update
echo force-unsafe-io | sudo tee /etc/dpkg/dpkg.cfg.d/unsafe-io > /dev/null
# All packages come from Ubuntu, so don't ask the other places the machine knows, such as Microsoft's.
grep -L "$servers" /etc/apt/sources.list.d/* | xargs -r sudo rm -f

# The browser and the packages at the same time, each for at most $1 seconds.
try() {
  PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 timeout -k 5 "$1" npx playwright install "$browser" &
  local browser_download=$! packages=0
  sudo timeout -k 5 "$1" env "PATH=$PATH" npx playwright install-deps "$browser" || packages=$?
  wait "$browser_download" && [ "$packages" = 0 ]
}

# The same, with ubuntu-mirror.mjs as the server. If there's a $2, that gets the packages there.
try_folder() {
  node .github/ubuntu-mirror.mjs "$folder" ${2:+"$2"} &
  local mirror=$! done=0
  echo http://127.0.0.1:8099/ | sudo tee "$servers" > /dev/null
  for _ in {1..50}; do (: > /dev/tcp/127.0.0.1/8099) 2> /dev/null && break; sleep 0.1; done
  try "$1" || done=$?
  kill "$mirror"
  return "$done"
}

# If it was stopped halfway through a package, let that end and tidy up, or the next try is refused.
tidy() {
  timeout 20 bash -c 'while pgrep -x "apt-get|dpkg" > /dev/null; do sleep 0.2; done'
  sudo timeout -k 5 60 dpkg --configure -a
}

if [ "$filled" = true ]; then
  try_folder 45 && exit
  echo "::warning::The packages for $browser from the cache didn't work. Getting them from Ubuntu."
  rm -rf "$folder"
  tidy
fi

if try_folder 45 "$nearby"; then
  echo "keep=true" >> "${GITHUB_OUTPUT:-/dev/null}" # The folder has everything now.
  exit
fi
echo "::warning::Installing $browser took too long or failed. Trying once more, from another server."
echo "$others" | sudo tee "$servers" > /dev/null
tidy
try 120
