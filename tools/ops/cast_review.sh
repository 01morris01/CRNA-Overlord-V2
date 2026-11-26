#!/usr/bin/env bash
# cast_review.sh: the OWNER-ONLY review address for the MetaHuman cast. Not the pilot, and not on the box students reach.
#
#   tools/ops/cast_review.sh start | stop | status | urls
#
# The MetaHuman student and patient figures are in git-ignored folders (assets/_lookdev/) of the pilot/mh-cast worktree and
# their licence is not settled, so they must not be on any server a student can reach. This serves that worktree from THIS
# Mac on port 8254 with the server's owner-only mode (server/private.mjs): nothing, not even a file, is sent without the
# owner's sign-in; accounts cannot be created; only this machine and home-network addresses are answered; every page
# carries the strip "Cast review — not part of the pilot build". The pilot export on the 3080 never contains these files
# (they are untracked, and the export copies tracked files only).
# It runs until this Mac restarts or "stop" is run; it is not installed as a service.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; OPS="$(cd "$HERE/../.." && pwd)"
ROOT="${CAST_ROOT:-$HOME/Developer/omni-wt/overlord-next-pilot-mhcast}"; PORT="${CAST_PORT:-8254}"
STATE="$HOME/Developer/crna-builds/overlord-pilot/ops/cast-review"; DATA="$STATE/data"; ACC="$STATE/owner-account.json"; PID="$STATE/server.pid"; LOG="$STATE/server.log"
ip() { ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo 127.0.0.1; }
urls() { local b="http://$(ip):$PORT"
  echo "Student selection (MetaHuman student, hair and scrub choices):  $b/world/index.html?cast=mh&character=1"
  echo "Patients on the table with the view switcher (choose 'airway' or 'oral' for the airway):"
  echo "  $b/world/index.html?lookdev=patient:_lookdev/owner_natasha_patient/,patient:_lookdev/owner_nr_patient/,patient:_lookdev/walter_patient/&lookdevUI=1"
  echo "Sign in as the account in $ACC"; }
case "${1:-}" in
  start)
    [ -d "$ROOT/assets/_lookdev" ] || { echo "no review folder at $ROOT/assets/_lookdev"; exit 1; }
    mkdir -p "$DATA"; chmod 700 "$STATE"
    if [ ! -f "$ACC" ]; then
      ( umask 077; node --input-type=module -e "import { openStore } from '$OPS/server/store.mjs'; import { randomBytes } from 'node:crypto'; import { writeFileSync } from 'node:fs'; const pw = randomBytes(9).toString('base64url'); const r = await openStore('$DATA').register('owner', pw); if (!r.ok) throw new Error(r.error); writeFileSync('$ACC', JSON.stringify({ _note: 'Owner sign-in for the cast review address on this Mac only. Not committed.', username: 'owner', password: pw }, null, 1));" )
      echo "owner account created; its password is in $ACC"
    fi
    if [ -f "$PID" ] && kill -0 "$(cat "$PID")" 2>/dev/null; then echo "already running (pid $(cat "$PID"))"; else
      OVERLORD_ROOT="$ROOT" OVERLORD_DATA="$DATA" OVERLORD_PORT="$PORT" OVERLORD_HTTPS_PORT=0 OVERLORD_TLS_CERT= OVERLORD_TLS_KEY= OVERLORD_PRIVATE=1 OVERLORD_LAN_ONLY=1 OVERLORD_REGISTRATION=closed \
        OVERLORD_INSTANCE=cast-review OVERLORD_CONTENT_SET=checkout OVERLORD_BANNER="Cast review — not part of the pilot build" nohup node "$OPS/server/overlord-server.mjs" >> "$LOG" 2>&1 &
      echo $! > "$PID"; sleep 1.5; echo "started (pid $(cat "$PID")), serving $(git -C "$ROOT" rev-parse --short HEAD) of $(git -C "$ROOT" rev-parse --abbrev-ref HEAD)"
    fi; urls ;;
  stop) if [ -f "$PID" ] && kill "$(cat "$PID")" 2>/dev/null; then echo "stopped"; else echo "not running"; fi; rm -f "${PID:?}" ;;
  status) if [ -f "$PID" ] && kill -0 "$(cat "$PID")" 2>/dev/null; then echo "running (pid $(cat "$PID")) on port $PORT: $(curl -s "http://127.0.0.1:$PORT/api/sync/health")"; else echo "not running"; fi ;;
  urls) urls ;;
  *) sed -n '2,5p' "$0"; exit 2 ;;
esac
