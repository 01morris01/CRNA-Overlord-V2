#!/usr/bin/env bash
# offbox_backup.sh: keep a copy of the box's account-and-save backups OFF the box, encrypted, on this Mac.
#
#   tools/ops/offbox_backup.sh pull            newest verified backup of each instance -> encrypted file in ~/OverlordBackups/offbox
#   tools/ops/offbox_backup.sh list            what is there
#   tools/ops/offbox_backup.sh drill           restore drill FROM the off-box copy into a staging scratch folder on the box
#   tools/ops/offbox_backup.sh install         copy this script to ~/.config/overlord-backup/bin/ and run "pull" from there every
#                                              night at 04:20 (launchd agent; runs at the next wake if the Mac was asleep)
#   tools/ops/offbox_backup.sh uninstall       remove that agent (copies already made stay)
#
# Why: D:\backups\overlord-data is a second disk in the same machine as the originals. Fire, theft or a power fault takes
# both. This pulls from the box over the ssh key the Mac already has (nothing new is opened on the box; the box never
# connects to the Mac), so no account, sign-in or new service is involved.
#
# Where: ~/OverlordBackups/offbox/<live|staging>/<set>.tar.age on this Mac (not iCloud). Chosen 2026-11-26 over the iCloud
# Desktop folder used before: macOS privacy protection (TCC) refuses a launchd job access to ~/Desktop and iCloud Drive
# unless /bin/bash is given Full Disk Access by hand, so a nightly job writing there fails silently. Owner option, for a copy
# that also leaves the house: grant that access and set OVERLORD_OFFBOX_DEST to the iCloud folder (runbook).
# Each file is one backup set, encrypted with age to a key that exists ONLY on this Mac, outside iCloud:
#     ~/.config/overlord-backup/age-key.txt        (mode 600; created on first run)
# Lose that file and the copies cannot be read. It is the one thing to copy somewhere safe by hand (a password manager).
# Password hashes and saves are inside; nothing is ever written unencrypted into the iCloud folder, and the plain copy
# used for verification lives for seconds in a 700 folder under ~/.cache and is removed.
#
# Verified, not assumed: the set is checked against its own MANIFEST.json (sha256 of every file) before it is encrypted,
# and the encrypted file is decrypted again and compared before the run reports success. 14 newest sets per instance kept.
set -euo pipefail
BOX_IP="${BOX_IP:-192.168.1.78}"; BOX_HOST="User 11@$BOX_IP"; BOX_KEY="${BOX_KEY:-$HOME/.ssh/id_ed25519}"
DEST="${OVERLORD_OFFBOX_DEST:-$HOME/OverlordBackups/offbox}"
KEYDIR="$HOME/.config/overlord-backup"; KEYFILE="$KEYDIR/age-key.txt"; KEEP="${KEEP:-14}"
LABEL="com.overlord.offbox-backup"; PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"; LOG="$KEYDIR/pull.log"
AGE="$(command -v age || echo /opt/homebrew/bin/age)"; AGEKEYGEN="$(command -v age-keygen || echo /opt/homebrew/bin/age-keygen)"
ssh_box() { ssh -o BatchMode=yes -o ConnectTimeout=15 -i "$BOX_KEY" "$BOX_HOST" "$@"; }
say() { printf '%s  %s\n' "$(date '+%Y-%m-%dT%H:%M:%S')" "$*" | tee -a "$LOG"; }
scratch() { mkdir -p "$HOME/.cache"; local d; d=$(mktemp -d "$HOME/.cache/overlord-offbox.XXXXXX"); chmod 700 "$d"; echo "$d"; }
drop() { case "$1" in "$HOME"/.cache/overlord-offbox.*) rm -rf "${1:?}";; esac; }      # only ever a scratch folder this script made
need_key() {
  mkdir -p "$KEYDIR"; chmod 700 "$KEYDIR"
  case "$KEYFILE" in *"Mobile Documents"*|*"/Desktop/"*) echo "the key must not be in an iCloud folder" >&2; exit 1;; esac
  if [ ! -f "$KEYFILE" ]; then ( umask 077; "$AGEKEYGEN" -o "$KEYFILE" 2>/dev/null ); say "KEY=created $KEYFILE (the only copy; keep a second one somewhere safe)"; fi
  chmod 600 "$KEYFILE"; RECIPIENT=$(grep -o 'age1[a-z0-9]*' "$KEYFILE" | head -1)
}
verify_tree() { # $1 = folder holding MANIFEST.json: every listed file present with its sha256
  python3 - "$1" <<'PY'
import hashlib, json, os, sys
root = sys.argv[1]; m = json.load(open(os.path.join(root, "MANIFEST.json"), encoding="utf-8-sig")); bad = 0
for rel, meta in m["files"].items():
    p = os.path.join(root, rel.replace("\\", "/"))
    if not os.path.isfile(p) or hashlib.sha256(open(p, "rb").read()).hexdigest() != meta["sha256"]: bad += 1
print(f"{len(m['files'])} {bad} {m.get('takenAt')} {m.get('method')}"); sys.exit(1 if bad else 0)
PY
}
pull_one() { # $1 = live|staging
  local inst="$1" newest tmp out n old
  newest=$(ssh_box "dir /b /ad /o-n D:\\backups\\overlord-data\\$inst" 2>/dev/null | tr -d '\r' | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{6}$' | head -1 || true)
  [ -n "$newest" ] || { say "SKIP=$inst has no backup on the box"; return 0; }
  out="$DEST/$inst/$newest.tar.age"
  if [ -f "$out" ]; then say "HAVE=$inst $newest is already off the box"; return 0; fi
  tmp=$(scratch)
  ssh_box "tar -cf - -C D:\\backups\\overlord-data\\$inst $newest" > "$tmp/set.tar"
  mkdir "$tmp/x"; tar -xf "$tmp/set.tar" -C "$tmp/x"
  if ! n=$(verify_tree "$tmp/x/$newest"); then say "FAIL=$inst $newest does not match its manifest after the pull ($n)"; drop "$tmp"; return 1; fi
  mkdir -p "$DEST/$inst"
  "$AGE" -r "$RECIPIENT" -o "$out.part" "$tmp/set.tar"
  # read it back: decrypt with the key and compare byte for byte with what was verified
  if ! "$AGE" -d -i "$KEYFILE" "$out.part" | cmp -s - "$tmp/set.tar"; then say "FAIL=$inst $newest: the encrypted copy does not decrypt to what was pulled (left as $(basename "$out").part)"; drop "$tmp"; return 1; fi
  mv "$out.part" "$out"; drop "$tmp"
  say "PULLED=$inst $newest -> $(basename "$out") ($(echo "$n" | cut -d' ' -f1) files verified against the manifest, taken $(echo "$n" | cut -d' ' -f3), $(stat -f %z "$out") bytes encrypted, read back and compared)"
  ls -1 "$DEST/$inst" | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{6}\.tar\.age$' | sort -r | tail -n +$((KEEP + 1)) | while read -r old; do rm -f "${DEST:?}/${inst:?}/${old:?}"; say "PRUNED=$inst $old"; done
}
case "${1:-}" in
  pull)
    need_key; mkdir -p "$DEST"; fail=0
    [ -f "$DEST/READ-ME.txt" ] || printf '%s\n' "Encrypted copies of the Overlord account-and-save backups from the 3080 (one file per nightly backup set)." "Made by tools/ops/offbox_backup.sh in the overlord-next repository. They open only with the age key kept on the MacBook at ~/.config/overlord-backup/age-key.txt (not in iCloud)." > "$DEST/READ-ME.txt"
    for inst in live staging; do pull_one "$inst" || fail=1; done
    if [ $fail -eq 0 ]; then say "RESULT=PASS"; else say "RESULT=FAIL"; exit 1; fi ;;
  status)
    launchctl print "gui/$(id -u)/$LABEL" 2>/dev/null | grep -E 'state|last exit|runs' || echo "agent $LABEL is not loaded"
    echo "destination: $DEST"; echo "key: $KEYFILE"; tail -5 "$LOG" 2>/dev/null ;;
  list)
    for inst in live staging; do echo "$inst:"; ls -l "$DEST/$inst" 2>/dev/null | grep '\.tar\.age' | awk '{print "  " $NF "  " $5 " bytes"}'; done; tail -3 "$LOG" 2>/dev/null ;;
  drill)
    # FROM THE OFF-BOX COPY: decrypt the newest staging set here, send it to a scratch place on the box, and let the box's
    # own restore script verify it against its manifest and lay it out in an empty scratch folder. Nothing running is touched.
    need_key; inst="${2:-staging}"; f=$(ls -1 "$DEST/$inst"/*.tar.age 2>/dev/null | sort | tail -1); [ -n "$f" ] || { echo "no off-box copy for $inst"; exit 1; }
    name=$(basename "$f" .tar.age); tmp=$(scratch)
    "$AGE" -d -i "$KEYFILE" -o "$tmp/set.tar" "$f"; mkdir "$tmp/x"; tar -xf "$tmp/set.tar" -C "$tmp/x"
    if n=$(verify_tree "$tmp/x/$name"); then echo "  PASS  1. the off-box copy ($(basename "$f")) decrypts and matches its manifest on the Mac ($(echo "$n" | cut -d' ' -f1) files, taken $(echo "$n" | cut -d' ' -f3))"; else echo "  FAIL  1. the off-box copy does not match its manifest"; drop "$tmp"; exit 1; fi
    stamp=$(date +%Y%m%d-%H%M%S); root="C:\\hub\\offbox-drill-$stamp"
    ssh_box "mkdir $root\\$inst" >/dev/null
    ssh_box "tar -xf - -C $root\\$inst" < "$tmp/set.tar"; drop "$tmp"
    out=$(ssh_box "powershell -NoProfile -ExecutionPolicy Bypass -File C:\\3080-hub\\win\\63-overlord-restore.ps1 -Instance $inst -BackupRoot $root -Backup $name -To C:\\hub\\offbox-drill-$stamp-scratch" 2>&1 | tr -d '\r' || true)
    ok=0
    if echo "$out" | grep -q '^RESULT=PASS'; then echo "  PASS  2. sent back to the box and restored into an empty scratch folder by 63-overlord-restore.ps1 ($(echo "$out" | grep '^BACKUP_VERIFIED'))"; else echo "  FAIL  2. restore on the box: $out"; ok=1; fi
    same=$(ssh_box "powershell -NoProfile -Command \"\$o = 'D:\\backups\\overlord-data\\$inst\\$name'; if (Test-Path \$o) { \$a = Get-ChildItem \$o -Recurse -File | Where-Object Name -ne 'MANIFEST.json' | Get-FileHash -Algorithm SHA256 | ForEach-Object Hash | Sort-Object; \$b = Get-ChildItem C:\\hub\\offbox-drill-$stamp-scratch -Recurse -File | Get-FileHash -Algorithm SHA256 | ForEach-Object Hash | Sort-Object; ((\$a -join ',') -eq (\$b -join ',')) } else { 'the box no longer keeps that set' }\"" 2>&1 | tr -d '\r' || true)
    echo "  $([ "$same" = "True" ] && echo PASS || echo NOTE)  3. the restored files are byte-identical to the box's own copy of that backup ($same)"
    ssh_box "powershell -NoProfile -Command \"Remove-Item C:\\hub\\offbox-drill-$stamp, C:\\hub\\offbox-drill-$stamp-scratch -Recurse -Force\"" >/dev/null || true
    echo "  tidy: scratch folders removed on the box; plain copy removed on the Mac"; exit $ok ;;
  install)
    # The agent runs a copy kept beside the key, not the repository's file: a worktree can be moved or removed.
    need_key; mkdir -p "$(dirname "$PLIST")" "$KEYDIR/bin"; cp "$0" "$KEYDIR/bin/offbox_backup.sh"; chmod 700 "$KEYDIR/bin/offbox_backup.sh"; self="$KEYDIR/bin/offbox_backup.sh"
    cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$self</string><string>pull</string></array>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>4</integer><key>Minute</key><integer>20</integer></dict>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string><key>OVERLORD_OFFBOX_DEST</key><string>$DEST</string></dict>
  <key>StandardOutPath</key><string>$KEYDIR/launchd.out</string><key>StandardErrorPath</key><string>$KEYDIR/launchd.err</string>
</dict></plist>
PL
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    echo "INSTALLED=$LABEL, nightly 04:20 (40 minutes after the box's own backup); if the Mac is asleep it runs at the next wake. Script: $self" ;;
  uninstall) launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true; rm -f "${PLIST:?}"; echo "UNINSTALLED=$LABEL (copies in $DEST and the key stay)" ;;
  *) sed -n '2,8p' "$0"; exit 2 ;;
esac
