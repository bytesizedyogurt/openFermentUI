#!/bin/bash
# Zig's C compiler, called as a Python build calls `cc` (scripts/preview/start.sh, where Apple's tools are absent).
# The flags that name Apple's SDK, its architecture and its bundles are left out: Zig carries its own headers and
# libraries for macOS, and Python loads a shared library as readily as a bundle.
args=()
while [ $# -gt 0 ]; do
  case "$1" in
    -isysroot | -arch) shift ;;
    -isysroot* | -bundle) ;;
    *) args+=("$1") ;;
  esac
  shift
done
target=()
if [ "$(uname -s)" = Darwin ] || [ "${OPENFERMENT_PREVIEW_CC_FOR:-}" = macos ]; then target=(-target aarch64-macos.14.0); fi
exec "$OPENFERMENT_PREVIEW_ZIG" cc ${target[@]+"${target[@]}"} "${args[@]}"
