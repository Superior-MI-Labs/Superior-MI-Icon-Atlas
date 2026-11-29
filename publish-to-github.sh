#!/usr/bin/env bash
# Retired: full-tree replacement and direct main pushes are not a release path.
set -Eeuo pipefail
printf '%s\n' 'STOP: This legacy publisher is retired.' \
  'Submit a reviewed pull request and use the qualified GitHub Pages workflow.' \
  'No repository or remote was modified.' >&2
exit 2
