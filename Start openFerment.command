#!/bin/bash
# openFerment on this Mac: open this file, or in Terminal
#
#   bash "Start openFerment.command"
#
# The first start gets what is missing, with your consent; every later start opens the same projects.
# `--help` lists the options. The work is in scripts/preview/start.sh.
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)" || exit 1
if [ ! -f "$here/scripts/preview/start.sh" ]; then
  echo "This file needs the openFerment folder it came in. Extract the whole ZIP, then open it from there."
  exit 1
fi
exec /bin/bash "$here/scripts/preview/start.sh" "$@"
