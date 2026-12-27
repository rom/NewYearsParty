#!/bin/sh
# Starts the party and opens the show full screen on this computer.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then echo "Node.js 20 or newer is needed. Get it at https://nodejs.org"; exit 1; fi
# A Mac would otherwise go to sleep in the middle of the party. This lasts for as long as the server runs.
if command -v caffeinate >/dev/null 2>&1; then caffeinate -dims -w $$ & fi
exec node start.js --open
