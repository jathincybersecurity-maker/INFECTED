#!/bin/zsh
# Starts the game server (:3001) and Vite client (:5173). Uses the portable Node in .node/ if present.
cd "${0:A:h}/.."
[ -x .node/bin/node ] && export PATH="$PWD/.node/bin:$PATH"
exec npm run dev
