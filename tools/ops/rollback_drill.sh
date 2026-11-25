#!/usr/bin/env bash
# rollback_drill.sh: roll the STAGING code back to an older commit and forward again, and prove each state.
#
#   tools/ops/rollback_drill.sh [OLDER_COMMIT]      default: the commit before the one staging serves now
#
#   1. a throwaway account with a marked save is created (code moves, data must not)
#   2. the older commit is asked for WITHOUT -AllowRollback: the deploy must refuse and staging must not move
#   3. the same with -AllowRollback: staging must then report the older commit
#   4. the account signs in and its save is intact on the older code
#   5. forward again to the original commit (no switch needed: it is a descendant): staging reports it, save intact
#   6. the deploy history on the box records the rollback and both moves; the live instance never restarted
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; . "$HERE/box.sh"
REPO="$(cd "$HERE/../.." && pwd)"
fail=0; ok() { echo "  PASS  $1"; }; bad() { echo "  FAIL  $1"; fail=1; }
health() { curl -s --max-time 10 -H 'connection: close' "$1/api/sync/health"; }
field() { python3 -c "import sys,json; print(json.load(sys.stdin).get('$1'))" 2>/dev/null; }
deploy() { box_ps 'C:\3080-hub\win\61-overlord-staging.ps1' "$@"; }

now=$(health "$STAGING_HTTP" | field commit); branch=$(health "$STAGING_HTTP" | field branch)
live0=$(health "http://$BOX_IP:8800")
old="${1:-$(git -C "$REPO" rev-parse "$now~1")}"; old=$(git -C "$REPO" rev-parse "$old")
echo "=== code rollback drill on STAGING: $now ($branch) -> $old -> back ==="
git -C "$REPO" merge-base --is-ancestor "$old" "$now" || { echo "the older commit is not an ancestor of what staging serves"; exit 2; }

user="rollback-$(date +%s)"; pw="rb-$(openssl rand -hex 8)"; marker="marker-$(openssl rand -hex 10)"
tok=$(curl -s -H 'connection: close' -H 'content-type: application/json' -d "{\"username\":\"$user\",\"password\":\"$pw\"}" "$STAGING_HTTP/api/sync/register" | field token)
curl -s -o /dev/null -X PUT -H 'connection: close' -H "authorization: Bearer $tok" -H 'content-type: application/json' -d "{\"baseRev\":0,\"data\":{\"drill\":\"$marker\"}}" "$STAGING_HTTP/api/sync/save?slot=world"
saved() { local t; t=$(curl -s -H 'connection: close' -H 'content-type: application/json' -d "{\"username\":\"$user\",\"password\":\"$pw\"}" "$STAGING_HTTP/api/sync/login" | field token)
          curl -s -H 'connection: close' -H "authorization: Bearer $t" "$STAGING_HTTP/api/sync/save?slot=world" | grep -q "$marker"; }
saved && ok "1. throwaway account $user with a marked save" || bad "1. could not create the account and save"

out=$(deploy -Branch "$branch" -Commit "$old")
if echo "$out" | grep -q 'DEPLOY REFUSED' && echo "$out" | grep -q 'NOT a descendant' && [ "$(health "$STAGING_HTTP" | field commit)" = "$now" ]; then
  ok "2. going backwards without -AllowRollback is refused, and staging still serves ${now:0:7}"
else bad "2. the deploy did not refuse: $(echo "$out" | tail -3)"; fi

out=$(deploy -Branch "$branch" -Commit "$old" -AllowRollback)
got=$(health "$STAGING_HTTP" | field commit)
if echo "$out" | grep -q '^MOVE=ROLLBACK' && echo "$out" | grep -q '^RESULT=PASS' && [ "$got" = "$old" ]; then
  ok "3. with -AllowRollback staging serves ${old:0:7} ($(echo "$out" | grep '^MOVE=' | cut -c1-80); $(echo "$out" | grep '^ROLLBACK_POINT=' | cut -d' ' -f1))"
else bad "3. rollback failed: serving $got; $(echo "$out" | tail -3)"; fi
saved && ok "4. the account signs in and its save is intact on the older code" || bad "4. the save is not readable after the rollback"

out=$(deploy -Branch "$branch" -Commit "$now")
got=$(health "$STAGING_HTTP" | field commit)
if echo "$out" | grep -q '^MOVE=forward' && echo "$out" | grep -q '^RESULT=PASS' && [ "$got" = "$now" ]; then
  ok "5. forward again without any switch: staging serves ${now:0:7}"
else bad "5. roll-forward failed: serving $got; $(echo "$out" | tail -3)"; fi
saved && ok "5. the save is intact after rolling forward" || bad "5. the save is not readable after rolling forward"

hist=$(box_cmd "Get-Content C:\\overlord-staging-data\\deploy-history.log -Tail 8")
echo "$hist" | grep -q "ROLLBACK ALLOWED from $now to $old" && ok "6. the deploy history on the box records the rollback" || bad "6. no ROLLBACK ALLOWED line in the history"
live1=$(health "http://$BOX_IP:8800")
[ "$live0" = "$live1" ] && ok "6. the live instance answered identically before and after ($(echo "$live1" | field commit | cut -c1-7), started $(echo "$live1" | field started))" || bad "6. the live instance changed: $live1"
box_ps 'C:\3080-hub\win\64-staging-delete-account.ps1' -Username "$user" | grep -q RESULT=PASS && echo "  tidy: drill account removed"
echo "--- last lines of C:\\overlord-staging-data\\deploy-history.log ---"; echo "$hist"
[ $fail -eq 0 ] && echo "ROLLBACK DRILL PASSED" || echo "ROLLBACK DRILL FAILED"; exit $fail
