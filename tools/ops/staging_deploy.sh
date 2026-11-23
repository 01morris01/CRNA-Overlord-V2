#!/usr/bin/env bash
# staging_deploy.sh: put a branch, tag or commit of this repository on the STAGING instance of the box.
#
#   tools/ops/staging_deploy.sh                          pilot/integration tip, whole checkout
#   tools/ops/staging_deploy.sh -Branch pilot/ops        another branch
#   tools/ops/staging_deploy.sh -Commit pilot-rc/20261123-0900 -ContentSet auto
#   tools/ops/staging_deploy.sh -AllowRollback -Commit <older>      go backwards (said out loud)
#
# Steps: 1. refresh the box's mirror with every local branch and tag (nothing reaches the box any other way);
#        2. run the guarded staging deploy on the box (win/61-overlord-staging.ps1; all arguments are passed to it);
#        3. ask staging and live, from this Mac, what they are serving. The live instance is never deployed by this script.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; . "$HERE/box.sh"
"$HUB/refresh-box-mirror.sh" --all | tail -3 || { echo "mirror refresh failed" >&2; exit 1; }
box_sync_scripts
out=$(box_ps 'C:\3080-hub\win\61-overlord-staging.ps1' "$@"); echo "$out"
echo "$out" | grep -q '^RESULT=PASS' || { echo "STAGING DEPLOY FAILED" >&2; exit 1; }
echo "--- from the Mac ---"
echo "staging: $(curl -s --max-time 10 "$STAGING_HTTP/api/sync/health")"
echo "live:    $(curl -s --max-time 10 "http://$BOX_IP:8800/api/sync/health")"
