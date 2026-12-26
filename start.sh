#!/bin/sh
# Starts the party and opens the show full screen on this computer.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then echo "Node.js 20 or newer is needed. Get it at https://nodejs.org"; exit 1; fi
exec node server.js --open
