#!/usr/bin/env bash
# Installs the browser in $1 and the Ubuntu packages it needs, for the screen tests on GitHub.
# Now and then a download there slows to a crawl. So the first try gets a short time limit, and the
# second one gets the packages from another server. If that fails too, this fails.
set -uo pipefail
browser=$1

# These machines are thrown away afterwards: nobody reads their manuals, and a power cut can't hurt.
sudo rm -f /var/lib/man-db/auto-update
echo force-unsafe-io | sudo tee /etc/dpkg/dpkg.cfg.d/unsafe-io > /dev/null

# The browser and the packages at the same time, each for at most $1 seconds.
try() {
  PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 timeout -k 5 "$1" npx playwright install "$browser" &
  local browser_download=$! packages=0
  sudo timeout -k 5 "$1" env "PATH=$PATH" npx playwright install-deps "$browser" || packages=$?
  wait "$browser_download" && [ "$packages" = 0 ]
}

try 45 && exit
echo "::warning::Installing $browser took too long or failed. Trying once more, from another server."
sudo sed -i '/priority:1$/d' /etc/apt/apt-mirrors.txt
# If it was stopped halfway through a package, let that end and tidy up, or the next try is refused.
timeout 20 bash -c 'while pgrep -x "apt-get|dpkg" > /dev/null; do sleep 0.2; done'
sudo timeout -k 5 60 dpkg --configure -a
try 120
