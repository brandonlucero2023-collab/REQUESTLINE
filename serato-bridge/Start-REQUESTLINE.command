#!/bin/bash
cd -- "$(dirname -- "$0")" || exit 1
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 22)' 2>/dev/null; then
  echo "Install Node.js 22 using the link on REQUESTLINE Companion Setup, then reopen this launcher."
  exit 1
fi
if [ ! -f node_modules/serato-connect/dist/remote/client.js ] || [ ! -d node_modules/bonjour-service ]; then
  npm ci --ignore-scripts --no-audit --no-fund || exit 1
fi
node bridge.cjs
