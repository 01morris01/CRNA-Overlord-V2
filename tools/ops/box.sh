#!/usr/bin/env bash
# box.sh: the few facts every ops script needs about the 3080 box, in one place. Source it.
#
#   box_ps  <file.ps1 on the box> [args...]   run a PowerShell script that lives on the box (C:\3080-hub\win\...)
#   box_cmd '<powershell one-liner>'          run a short PowerShell command
#
# The Windows account name has a space in it; PowerShell 5.1 reads scripts as ANSI (keep them ASCII); -File cannot take a
# path with a space; scp to a path with a space fails silently. Everything here stays inside those limits.
BOX_IP="${BOX_IP:-192.168.1.78}"
BOX_HOST="${BOX_HOST:-User 11@$BOX_IP}"
BOX_KEY="${BOX_KEY:-$HOME/.ssh/id_ed25519}"
BOX_TS_NAME="${BOX_TS_NAME:-3080-hub.tail9eadeb.ts.net}"
HUB="${HUB:-$HOME/Desktop/3080-hub}"
STAGING_HTTP="http://$BOX_IP:8810"
STAGING_HTTPS_LAN="https://$BOX_IP:8811"
STAGING_HTTPS_TS="https://$BOX_TS_NAME:8811"
box_ssh() { ssh -o BatchMode=yes -o ConnectTimeout=10 -i "$BOX_KEY" "$BOX_HOST" "$@" 2>&1 | tr -d '\r'; }
box_ps()  { local f="$1"; shift; box_ssh "powershell -NoProfile -ExecutionPolicy Bypass -File $f $*"; }
box_cmd() { { printf '%s\n\n' "$1"; } | ssh -o BatchMode=yes -o ConnectTimeout=10 -i "$BOX_KEY" "$BOX_HOST" 'powershell -NoProfile -ExecutionPolicy Bypass -Command -' 2>&1 | tr -d '\r'; }
box_put() { scp -q -i "$BOX_KEY" "$1" "$BOX_HOST:$2"; }          # $2 like C:/3080-hub/win/name.ps1 (no spaces)
# Push the ops scripts kept in ~/Desktop/3080-hub/win to the box, so what runs there is what is on the Mac.
box_sync_scripts() { local f; for f in "$HUB"/win/6[0-9]-*.ps1; do [ "$(basename "$f")" = "60-overlord-service.ps1" ] && continue; box_put "$f" "C:/3080-hub/win/$(basename "$f")"; done; }
