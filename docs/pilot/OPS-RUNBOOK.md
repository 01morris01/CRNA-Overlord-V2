# Operations runbook: staging, backups, restore, rollback, off-LAN access, release candidates

Written 23 November 2026. Every command here was run on that date unless the line says "not run". The box is the RTX 3080 PC
(`DESKTOP-PRJI0F7`, 192.168.1.78, tailnet name `3080-hub.tail9eadeb.ts.net`). Box scripts live in `~/Desktop/3080-hub/win/`
on the Mac and are copied to `C:\3080-hub\win\` on the box. Mac-side tools are in `tools/ops/` in this repository.

Short form used below: `box <script> <args>` means

    ssh -i ~/.ssh/id_ed25519 "User 11@192.168.1.78" 'powershell -NoProfile -ExecutionPolicy Bypass -File C:\3080-hub\win\<script> <args>'

## 1. The two instances

| | Live | Staging |
|---|---|---|
| Purpose | the owner's own build and account | candidate builds for the pilot; throwaway accounts |
| Checkout | `C:\overlord-next` | `C:\overlord-staging` |
| Accounts and saves | `C:\overlord-data` | `C:\overlord-staging-data` |
| Boot task (SYSTEM) | `OverlordWorld` | `OverlordStaging` |
| Ports | 8800 HTTP, 8801 HTTPS | 8810 HTTP, 8811 HTTPS |
| Firewall rules | `overlord-8800`, `overlord-8801` | `overlord-staging-8810`, `overlord-staging-8811` |
| Scope of both | 192.168.1.0/24 and 100.64.0.0/10 (LAN and tailnet) | the same |
| Branch | `overlord/integration` | `pilot/integration` (or `-Branch`) |
| Settings | machine-level `OVERLORD_*` variables | `C:\hub\overlord-staging-launch.mjs`, written by each deploy |
| Deploy script | `60-overlord-service.ps1` (unchanged) | `61-overlord-staging.ps1` |
| Certificates | LAN self-signed by default, Let's Encrypt for the `.ts.net` name by SNI | the same two files, the same plan |

Staging never writes a machine-level variable, and `61-overlord-staging.ps1` refuses to run if any of its names or ports
equal the live ones. Every staging deploy ends by reading the live instance's health and printing it.

What each says about itself: `curl http://192.168.1.78:8810/api/sync/health` returns `commit`, `branch`, `instance`
(`staging`), `content.set` (`checkout` or `pilot-export`), `registration` (`open` or `closed`), `deviceTests`. The live
instance (commit 39ea409) predates those fields and reports commit and branch only.

## 2. Getting work onto the box

The box takes commits from its own mirror (`C:\backups\overlord-next\mirror.git`), and the mirror takes them from the Mac:

    ~/Desktop/3080-hub/refresh-box-mirror.sh --all

Sends only what the mirror lacks, for every local branch and tag, then compares the two listings and fails unless they
are identical. A branch that was rewritten on the Mac has its old mirror tip parked under `refs/superseded/<stamp>/`
first, so the mirror never loses a commit. (Before 23 Nov, `--all` compared one branch and exited early; branches made
since the last refresh never reached the box.)

## 3. Deploying to staging

From the repository on the Mac:

    tools/ops/staging_deploy.sh                                   # pilot/integration tip, whole checkout
    tools/ops/staging_deploy.sh -Branch pilot/ops                 # another branch
    tools/ops/staging_deploy.sh -Commit pilot-rc/20261123-0900    # a tag or commit
    tools/ops/staging_deploy.sh -ContentSet export                # serve the pilot export (see below)
    tools/ops/staging_deploy.sh -Registration closed -TrustProxy  # for a public address

It refreshes the mirror, copies the `6x-*.ps1` scripts to the box, runs `61-overlord-staging.ps1` and prints what staging
and live report afterwards. The guards are the live script's, unchanged: full history, mirror first, the commit being
replaced must be in the mirror, the target must descend from what is running unless `-AllowRollback`, local changes stop
the deploy unless `-DiscardLocalChanges`, the previous commit is tagged `deploy/prev-<stamp>` and logged in
`C:\overlord-staging-data\deploy-history.log`, and after the start the server is asked which commit, branch, instance and
content set it is running; a mismatch is `RESULT=FAIL`.

### Whole checkout or pilot export: one switch

`-ContentSet checkout` (default) serves `C:\overlord-staging` itself. `-ContentSet export` runs
`node tools\pilot_export.mjs --out C:\overlord-staging-export.new` in the deployed commit (the output folder is also in
`PILOT_EXPORT_OUT`), requires `world\index.html` in the result, writes a `PILOT_EXPORT.json` manifest if the tool did not,
swaps it into `C:\overlord-staging-export` and points the server's root at it; the server code still runs from the
checkout and is not inside the served folder. `-ContentSet auto` uses the export when the tool exists and builds, and
otherwise serves the checkout with a `WARN=` line. **Assumption to confirm when `tools/pilot_export.mjs` lands** (it was
not on any branch on 23 Nov): that it accepts `--out <folder>` or reads `PILOT_EXPORT_OUT`. If its command line differs,
change the one line in `61-overlord-staging.ps1` that calls it.

Even when the whole checkout is served, the server refuses `server/`, `tools/`, `docs/`, `scripts/`, `analysis/`, `api/`,
any `node_modules`, `test` or `tests` folder, top-level `*.md`, `package*.json`, `vercel.json`, `VERSION`, and anything
starting with a dot (404 or 403). That is a floor, not the rights boundary: licensed content elsewhere in the tree is
still served until the export exists (roadmap R7).

### Removing staging

    box 61-overlord-staging.ps1 -Remove

stops and unregisters `OverlordStaging`, removes the two firewall rules and the launcher. It leaves `C:\overlord-staging`,
`C:\overlord-staging-data` and `C:\overlord-staging-export` and says so.

## 4. Backups of accounts and saves

Task `OverlordBackup` (SYSTEM, daily 03:40, runs at the next start if the box was off) runs `62-overlord-backup.ps1`:

    C:\overlord-data          ->  D:\backups\overlord-data\live\<yyyy-MM-dd_HHmmss>\
    C:\overlord-staging-data  ->  D:\backups\overlord-data\staging\<yyyy-MM-dd_HHmmss>\

- **Consistent snapshot**: one Volume Shadow Copy of `C:` per run; both directories are copied out of that frozen
  instant while both servers keep running. If a shadow copy cannot be made the script copies, hashes source and copy, and
  repeats until two passes agree; `MANIFEST.json` records which method was used (`vss-shadow-copy` on every run so far).
- **Verified**: each folder has `MANIFEST.json` with the sha256 of every file; the copy is compared with the snapshot
  before the run reports `BACKUP_OK`.
- **Retention**: the backups of the 14 most recent days that have one; older dated folders are removed.
- **Closed**: `D:\backups\overlord-data` is readable by SYSTEM and Administrators only, like the originals.
- **Log**: `D:\backups\overlord-data\backup.log`; `last-run.json` is what `verify.sh` reads (fails when the last run
  failed or is older than 26 hours, or the task is missing).

By hand: `box 62-overlord-backup.ps1` (both) or `box 62-overlord-backup.ps1 -Instances staging`.
Remove the task: `box 62-overlord-backup.ps1 -Uninstall` (backups already taken stay).

Not covered: a copy off the box. D: is a second disk in the same machine; a fire, theft or a failed power supply takes
both. The save data is small (kilobytes per account), so copying `D:\backups\overlord-data` to the Mac or a cloud drive is
cheap; where it should go is the owner's choice and is not set up.

## 5. Restore

    box 63-overlord-restore.ps1 -Instance staging -List                      # what there is
    box 63-overlord-restore.ps1 -Instance staging -To C:\hub\look            # copy a backup to a scratch folder; touches nothing
    box 63-overlord-restore.ps1 -Instance staging                            # whole instance, newest backup
    box 63-overlord-restore.ps1 -Instance staging -Backup 2026-11-23_034000  # a named one
    box 63-overlord-restore.ps1 -Instance staging -SaveOf <username> -Slot world   # one person's save only
    box 63-overlord-restore.ps1 -Instance live -ConfirmLive                  # the live instance; never run

Every restore first checks the backup against its manifest and refuses a damaged one. Nothing is deleted:

- whole instance: the task is stopped, the data directory is renamed to `<data>.pre-restore-<stamp>`, the backup is
  copied in and verified, permissions are re-applied, the task is started and health is read. If the copy does not verify,
  the previous directory is put back (this path ran for real on 23 Nov, by accident, and put the data back). Sessions go
  back to the backup's moment: anyone who signed in after it signs in again.
- one person's save: the service keeps running and nobody else's file is touched. The file that was in place is moved to
  `<data>\pre-restore\<stamp>\`. That person's device, on its next save, is told its copy is based on another revision
  and keeps its own copy locally (the normal conflict path).

**Which to use when a student says "my progress is gone"**: `-SaveOf`. A whole-instance restore rolls every other
student back to last night.

### The drills (staging only)

    node tools/ops/restore_drill.mjs        # 12 of 12 on 23 Nov
    tools/ops/rollback_drill.sh <older>     # 8 of 8 on 23 Nov

`restore_drill.mjs`: creates a throwaway account and a save with a random marker, backs up staging, deletes the account
and its save (`64-staging-delete-account.ps1`), confirms sign-in fails and the old session is refused, restores, signs in
with the same password and reads the same marker back; then overwrites the save, restores only that account's save and
reads the marker again; then a scratch restore; then confirms the live instance has the same commit, account count and
start time as before.

`rollback_drill.sh`: asks for an older commit without `-AllowRollback` (must be refused, staging must not move), then
with it (staging must report the older commit and the account's save must be intact), then forward again (no switch), and
checks the history file records the rollback.

## 6. Rolling the code back

    tools/ops/staging_deploy.sh -AllowRollback -Commit <older commit or deploy/prev-... tag>

`C:\overlord-staging-data\deploy-history.log` lists every move with the tag of what was replaced. Accounts and saves are
outside the checkout and are not affected by a code rollback (drilled). For the live instance the same switch exists on
`60-overlord-service.ps1`; it was not exercised in this work.

## 7. Access rules on the server (commit on `pilot/ops`)

- A session token reaches only its own account's two slots. There is no parameter, header or body field that names
  another account (15 attempts in `tools/ops/isolation_check.mjs`, all refused or ignored).
- Without a token: the game's static files, `GET /api/sync/health`, sign-in and account creation. Everything else under
  `/api/` answers 401.
- Sign-in limits: 10 wrong passwords lock a username for 15 minutes, right password included (existing); 60 failed
  sign-ins from one address in 15 minutes block that address (new); 40 new accounts from one address in an hour (new);
  every 429 carries `Retry-After`. The per-address numbers are sized for a class behind one network address; they are an
  engineering assumption, not a measured need.
- `OVERLORD_REGISTRATION=closed` (deploy with `-Registration closed`) refuses new accounts with a plain message. Accounts
  are then made on the box: `box 67-staging-create-accounts.ps1 -Count 12 -Prefix student` writes usernames and generated
  passwords once to `C:\hub\staging-accounts-<stamp>.txt` (Administrators only). Hand them out and delete the file.
- `OVERLORD_TRUST_PROXY=1` (deploy with `-TrustProxy`) makes the limits use the forwarded client address when the
  request arrives from loopback. Needed behind Funnel, where every request comes from 127.0.0.1. Whether Funnel sets
  `X-Forwarded-For` to the real client address was **not verified** (Funnel was not enabled); check it on the first enable
  by signing in wrongly from a phone and reading the `from` field of a device-test result.

Run against staging at any time: `node tools/ops/isolation_check.mjs https://3080-hub.tail9eadeb.ts.net:8811 --resolve 192.168.1.78`
(refuses a server that does not say it is staging). Ports: `python3 tools/ops/port_scan.py` (three minutes; compares
every open port with `tools/ops/expected_ports.json`).

## 8. Reaching staging from outside the house

State on 23 Nov: Tailscale 1.104.7 on the box, signed in, 0 other devices on the tailnet, no Serve or Funnel
configuration, the `funnel` node attribute **not** granted. Nothing was enabled. Both options below are status-only until
the owner runs the enable step.

### Option A: Tailscale Funnel (students need nothing installed)

    box 65-overlord-offlan-funnel.ps1                                    # status and the commands; changes nothing
    box 65-overlord-offlan-funnel.ps1 -Enable -IUnderstandThisIsPublic   # THE ONE COMMAND (owner)
    box 65-overlord-offlan-funnel.ps1 -Disable                           # rollback, immediate

Public address when on: `https://3080-hub.tail9eadeb.ts.net/` (port 443; Funnel forwards to `http://127.0.0.1:8810`).

What it exposes, to the whole internet: everything staging serves (the game's files and the `/api/` sign-in, account and
save routes) and nothing else on the box. The enable step refuses unless staging reports `registration: closed` and
content set `pilot-export` (`-AllowWholeCheckout` overrides the second for a short supervised test), so the order is:

1. `tools/ops/staging_deploy.sh -ContentSet export -Registration closed -TrustProxy`
2. `box 67-staging-create-accounts.ps1 -Count <n> -Prefix student`
3. the enable command. The first time, Tailscale prints a `login.tailscale.com` link to grant the `funnel` attribute
   (owner's sign-in in a browser); run the enable command again afterwards.
4. from a phone on cellular data: open the address, sign in with a student account, run the device test.

Costs and limits: Funnel is rate-limited by Tailscale (not a CDN; the first load is about 40 MB); the box and the home
connection must be up; the house's public IP is not revealed (traffic goes through Tailscale's relays).
Rollback: `-Disable` runs `tailscale funnel --https=443 off` and confirms nothing is published.

### Preconditions re-checked against the release candidate (26 November 2026, `55896e6`)
`65-overlord-offlan-funnel.ps1` (status only) on the RC build: content set `pilot-export` yes; registration closed yes;
**deployed with -TrustProxy: no**; **demonstration exam off: no** (the RC is deployed with `-DemoExam on` for the exam
sitting check); funnel attribute **not granted**; Funnel now: no serve config. The enable step refuses in each of those
three states, so nothing can be published by accident. The owner's steps, in order:
1. On the Mac, from the integration worktree:
   `tools/ops/staging_deploy.sh -ContentSet export -Registration closed -DemoExam off -TrustProxy`
2. `box 67-staging-create-accounts.ps1 -Count <n> -Prefix student`; hand out the passwords and delete the file.
3. `ssh -i ~/.ssh/id_ed25519 "User 11@192.168.1.78" 'powershell -NoProfile -ExecutionPolicy Bypass -File C:\3080-hub\win\65-overlord-offlan-funnel.ps1 -Enable -IUnderstandThisIsPublic'`.
   The first time, it prints a login.tailscale.com link. Approving it needs the owner's Tailscale sign-in. Then run the command again.
4. Undo: the same script with `-Disable`.

What becomes public at `https://3080-hub.tail9eadeb.ts.net/` (Funnel forwards only `http://127.0.0.1:8810`):
- **Files:** the pilot export's 1,394 files (manifest sha256 `c04d0443...` for `55896e6`), and nothing outside it. Held-back
  paths, answer keys and the manifest answer 404 (exposure check 28 of 28).
- **Sign-in and saves:** `/api/sync/*` (sign-in only, since registration is closed; the saves of a signed-in student),
  with the per-address limits that `-TrustProxy` makes count real addresses.
- **Keys:** `/api/pilot/plan|key|released` (a key only after that student's plan).
- **Exam:** `/api/exam/*`. With the demonstration form off there is no form to sit: status answers, start refuses.
- **Device tests:** `POST /api/device-test/result`, which needs a signed-in student.

Nothing else on the box is published: not live 8800/8801, JARVIS, Ollama, Prowlarr, Sunshine or ssh. The box name is already
in certificate-transparency logs.

### Option B: tailnet only (nothing public)

    box 66-overlord-offlan-tailnet.ps1      # status, a local test of the tailnet path, and the owner's steps; changes nothing

Students install Tailscale and are invited as users or have the one machine shared with them, then open
`https://3080-hub.tail9eadeb.ts.net:8811/world/index.html`. Nothing needs enabling on the box. **The access policy must be
changed first**: every service on the box (JARVIS, Ollama, Prowlarr, Sunshine, the live Overlord, ssh) accepts the whole
tailnet range, so an invited or shared account could reach all of them under the default allow-all policy. The script
prints a policy that limits everyone but the owner to `tcp:8811`. Rollback: remove the user or revoke the share in the
admin console; restore the previous policy text.

### Which

| | A: Funnel | B: tailnet only |
|---|---|---|
| Student setup | none: a link | install an app, accept an invite |
| Public exposure | staging's HTTP surface | none |
| Needs before use | pilot export (R7), closed registration, the funnel attribute | an access policy; 3 free users on the Personal plan, or node sharing |
| Owner steps | one command, one browser approval | invitations and a policy edit |
| Undo | one command | remove users |

The choice is the owner's (roadmap D2). Neither replaces a hosted server if the pilot must run while the house is offline.

## 9. Device test (roadmap D1)

**Owner, three lines (26 November 2026, staging at `55896e6`).** Accounts `owner-ipad` and `owner-phone` were issued on
staging; their passwords are only in `~/Developer/crna-builds/overlord-pilot/ops/owner-device-test-accounts.txt` on the Mac
(mode 600).
1. On the iPad, then on the phone, both on the home Wi-Fi, open `http://192.168.1.78:8810/world/device-test.html`.
2. Tap "Hide panel", sign in with that device's account, choose a character, walk in. Then tap the "Test" pill and answer each step: Worked, Did not work or Not tried.
3. Tap **Send results**. The result is stored on the box, marked as a real device rather than emulated; tell Claude it is there.

`/world/device-test.html` on staging runs the game in a frame and walks a tester through ten steps (sign in, walk in,
move, turn the device, one clinical interaction, narration, 30 seconds in the operating room, debrief, save, resume). For
each step it shows what the page saw for itself and asks the person whether it worked. It records the device, browser,
build, load time and transfer size, frame statistics per room with the slowest 20-second stretch, orientation changes,
whether the on-screen controls fit (overlap, off-screen, under a notch, smaller than 44 px), script errors and which
sounds played. Results go to `C:\overlord-staging-data\device-tests\*.json`, stamped by the server with the account,
commit, instance and address. A run in an automated or emulated browser is labelled EMULATED on screen and in the file.

Limits, said on the page or here: the page cannot hear, so narration is the tester's word; safe-area insets inside a
frame may differ from the game's own page on a notched phone (both are recorded, and the difference is flagged); the
"heaviest scene" is the operating room by decision (docs/pilot/CHECKS.md measured it slowest on the High setting), and the
lowest sustained figure in any room is also reported.

Read the results on the Mac:

    ssh -i ~/.ssh/id_ed25519 "User 11@192.168.1.78" 'powershell -NoProfile -Command "Get-ChildItem C:\overlord-staging-data\device-tests | Sort-Object Name | Select-Object -Last 5 | ForEach-Object { Get-Content $_.FullName -Raw }"'

## 10. Release candidate

    python3 tools/ops/release_candidate.py            # tags pilot/integration, deploys, runs everything, writes the report
    python3 tools/ops/release_candidate.py --ref <branch> --no-tag --only "isolation;offline"    # a partial dry run

Output: `~/Developer/crna-builds/overlord-pilot/ops/rc/<stamp>/RC-REPORT.md` with every check's own log beside it, and a
copy at `.../ops/RC-REPORT-latest.md`. About 70 minutes for the whole set. `verify.sh` afterwards fails if staging is
behind the Mac's newest `pilot-rc/*` tag, and (once a `pilot-release/*` tag exists) if live is behind that.

## 11. Everything on the box that this work added, and how to undo it

| What | Undo |
|---|---|
| `C:\overlord-staging` (checkout), `C:\overlord-staging-data` (throwaway accounts, device-test results, deploy history) | `box 61-overlord-staging.ps1 -Remove`, then delete the two folders |
| Task `OverlordStaging` (boot, SYSTEM) | removed by `-Remove` |
| Firewall rules `overlord-staging-8810`, `overlord-staging-8811` (LAN + tailnet) | removed by `-Remove` |
| `C:\hub\overlord-staging-launch.mjs` | removed by `-Remove` |
| Task `OverlordBackup` (daily 03:40, SYSTEM) | `box 62-overlord-backup.ps1 -Uninstall` |
| `D:\backups\overlord-data\` (dated copies of both data directories, log, last-run.json) | delete the folder |
| `C:\3080-hub\win\61..67-*.ps1` (scripts) | delete the files |
| Mirror `C:\backups\overlord-next\mirror.git`: 18 branches added, 2 moved forward, then later commits and `pilot-rc/*` tags | nothing to undo; the mirror only gains |

Not changed: `C:\overlord-next`, `C:\overlord-data`, task `OverlordWorld`, the machine-level `OVERLORD_*` variables, the
firewall rules of any other service, Tailscale's configuration, anything under `D:\overlord-mh` or `D:\UnrealEngine`.
A shadow copy of `C:` is created and deleted by each backup run; none is left behind.

## 12. Round 2 additions (24 November 2026)

### Answer keys and the export manifest are not files
`tools/pilot_export.mjs OUT [--protected DIR]` writes the answer keys and the full manifest to `OUT.protected` (the deploy
uses `C:\overlord-staging-protected`, SYSTEM and Administrators only, and sets `OVERLORD_PROTECTED`). The server refuses any
`answer-keys` path and any export manifest name as a static file. Keys are released by `GET /api/pilot/key?patient=pNN`
(signed in) after that student's plan is on record through `POST /api/pilot/plan?patient=pNN`; see `server/pilot.mjs` and
the client module `core/pilotKey.js`. Plans recorded for the release are in `<data>\pilot\plans\`.

### Checking the exposure of a running server
    node tools/ops/exposure_check.mjs http://192.168.1.78:8810 --account <student>.json      # about 10 minutes, 14,500 requests
    uv run --with playwright==1.65.2 python3 tools/ops/gate_check.py http://192.168.1.78:8810 OUT <student>.json
    uv run --with playwright==1.65.2 python3 tools/ops/cache_check.py OUT 8252                # local servers, a kept browser profile
With registration closed, accounts for checks are issued on the box: `box 67-staging-create-accounts.ps1 -Names a,b`
(passwords land once in `C:\hub\staging-accounts-<stamp>.txt`; read and delete it). `isolation_check.mjs` takes two of them
with `--account-a` and `--account-b`.

### A browser that met an older build
A pilot export answers `/sw.js` with a worker that deletes the origin's caches and unregisters; the sign-in page does the
same. Nothing to run. `OVERLORD_EXPORT_SW=off` exists only for `cache_check.py` to show the problem.

### Off-box copy of the backups (nightly on the Mac since 26 November 2026)
    tools/ops/offbox_backup.sh pull        # newest verified set of each instance -> one encrypted file each
    tools/ops/offbox_backup.sh list        # what is on the Mac
    tools/ops/offbox_backup.sh status      # the launchd agent's state, last exit code, last log lines
    tools/ops/offbox_backup.sh drill       # decrypt the newest staging set ON THE MAC, send it to the box, restore into a scratch folder, compare
    tools/ops/offbox_backup.sh install     # (done) copy the script to ~/.config/overlord-backup/bin/ and run "pull" from there nightly at 04:20
    tools/ops/offbox_backup.sh uninstall   # remove the agent; the copies and the key stay

- **What runs:** launchd agent `com.overlord.offbox-backup` (`~/Library/LaunchAgents/com.overlord.offbox-backup.plist`),
  04:20 every night, 40 minutes after the box's 03:40 backup. A Mac that is asleep at 04:20 runs it at the next wake. It
  runs `~/.config/overlord-backup/bin/offbox_backup.sh pull` (a copy, so moving or deleting a worktree does not break it;
  run `install` again after changing the script). Log: `~/.config/overlord-backup/pull.log` (plus `launchd.out`/`.err`).
- **What it pulls:** for `live` and `staging`, the newest folder under `D:\backups\overlord-data\<instance>` on the box, over
  the Mac's existing ssh key (the box never connects to the Mac). It is checked against its own `MANIFEST.json` (sha256 of
  every file) on the Mac before it is encrypted, and the encrypted file is decrypted again and compared byte for byte
  before the run reports `RESULT=PASS`. A set already on the Mac is not pulled again.
- **Where:** `~/OverlordBackups/offbox/<instance>/<date_time>.tar.age`. Not the iCloud Desktop folder used on 24 November:
  macOS privacy protection refuses a launchd job access to `~/Desktop` and iCloud Drive unless `/bin/bash` is given Full
  Disk Access by hand, so a nightly job writing there fails. **Owner option (a copy that also leaves the house):** System
  Settings > Privacy & Security > Full Disk Access > add `/bin/bash`; then
  `OVERLORD_OFFBOX_DEST="$HOME/Desktop/Desktop - Shawn’s MacBook Pro/overlord-backups" tools/ops/offbox_backup.sh install`.
  The copies are encrypted, so iCloud holds only ciphertext.
- **Encryption:** `age` (Homebrew) to the key `~/.config/overlord-backup/age-key.txt` (mode 600, folder 700, outside iCloud;
  the script refuses a key path inside iCloud or the Desktop). **That key has no second copy. Without it the copies cannot be
  opened.** Owner: put a copy of that file in a password manager.
- **Retention:** 14 newest sets per instance (`KEEP=14`); older ones are deleted after a successful new pull. Checked on
  26 November with 15 dummy older files: after one pull, 14 remained and the two oldest were pruned.
- **Verified 26 November 2026:** pull of live `2026-11-26_034011` (5 files) and staging `2026-11-26_034011` (272 files),
  both read back and compared; `drill staging` from the Mac copy: decrypts and matches its manifest on the Mac, restored on
  the box by `63-overlord-restore.ps1` into an empty scratch folder (272 files match), byte-identical to the box's own set,
  scratch folders removed. A second drill on the Mac: the decrypted staging set served by `server/overlord-server.mjs` on
  127.0.0.1 reported 71 accounts and signed one in with its password and returned its world save. The agent was then run
  once under launchd (`launchctl kickstart`): exit code 0, `HAVE=` for both sets.

### Unreal and Epic firewall rules
    box 68-unreal-firewall-scope.ps1            # list; changes nothing
    box 68-unreal-firewall-scope.ps1 -Apply     # export the policy to C:\hub\firewall-backup-<stamp>.wfw, then narrow to this machine only
    box 68-unreal-firewall-scope.ps1 -Apply -Lan    # editor and trace server reachable from the local subnet (Multi-User, Live Link, remote Insights)
    box 68-unreal-firewall-scope.ps1 -Revert    # back to "any address"
Whole-policy restore: `netsh advfirewall import C:\hub\firewall-backup-<stamp>.wfw` on the box.

**Applied 26 November 2026 13:24 with `-Apply -Lan`.** The 10 inbound allow rules (TCP and UDP each for EpicGamesLauncher,
EpicWebHelper, zenserver: remote address = the box's own 192.168.1.78; UnrealEditor, UnrealTraceServer: LocalSubnet) now
also have edge traversal **Block**: Windows had made them "Defer to user", which it refuses to combine with an address
scope. Profiles (Private, Public), programs and ports are unchanged; outbound is untouched; loopback is never filtered.
Policy exported first: `C:\hub\firewall-backup-20261126-132237.wfw` (taken before a first attempt that changed nothing)
and `C:\hub\firewall-backup-20261126-132415.wfw`. Undo: `68-unreal-firewall-scope.ps1 -Revert` (remote Any, edge
DeferToUser) or `netsh advfirewall import` of either file. Verified after: `UnrealEditor-Cmd.exe -nullrhi -unattended`
starts, initialises and exits in 25 s (`LogExit: Exiting`; probe commandlet name deliberately unknown so nothing is
written); the Epic launcher keeps running and responding; the editor session open since 23 November is untouched; port
scan from the Mac: 20 open ports, all expected (the Mac is on the local subnet, so the editor and trace ports still answer
it; addresses outside the subnet, the tailnet's 100.x included, no longer reach them).

**Never use `-run=ResavePackages` as a start test**: it ignores `-help` and rewrites engine content. It was run once by
mistake on 26 November (3 minutes, 92 files under `Engine\Content`, list in the ops notes folder); the 92 were restored from
the Mac's identical install (`/Users/Shared/Epic Games/UE_5.8`, same changelist 58902052) and all match it by sha256. The
resaved versions are in `C:\hub\ue-resaved-20261126\`. The Epic launcher's Verify on UE 5.8 would also restore them.

### The mirror refresh
`refresh-box-mirror.sh --all` no longer stops on "Refusing to create empty bundle": a bundle is made only when some ref
brings new commits, and every ref whose commit the mirror holds is set there directly. The comparison of the two listings
at the end still decides success.

## Gated asset folders (off by default; server/gated.mjs)

Without it, any device on the LAN can fetch every static file of staging with no login (licence review, 26 Nov: e.g.
`assets/level/clinical.glb` and the narration MP3s answer 200). Only the answer keys were protected.

- `OVERLORD_GATED_ASSETS=1`: files under `/assets/characters/`, `/assets/people/`, `/assets/models/patient/`, `/assets/garments/`,
  `/assets/audio/narration/` and `/assets/review/` answer **401** signed out and **200** signed in, with
  `cache-control: no-store, private` and `x-overlord-gated: 1` (the offline worker does not keep them either). A folder is never
  listed (404). `OVERLORD_GATED_PATHS=/assets/a/,/assets/b/` replaces the list. Plain file requests carry the session in the
  HttpOnly cookie the server sets at sign-in; a session signed in before the switch asks for it once (`POST /api/sync/cookie`,
  called from core/sync.js `ensureAssetCookie`). Signing out clears it.
- `OVERLORD_REVIEW_CONTAINER=1` (with the gate): `/assets/review/` files are never sent raw. `GET /api/assets/review?f=NAME`
  returns them AES-256-CTR encrypted under a key for that session on that running process (`GET /api/assets/review-key`);
  core/reviewAsset.js opens them in memory. A restart changes every key.
- What it achieves: it limits who can fetch the files to signed-in accounts on that instance, and keeps them out of shared
  caches. What it does not: a signed-in person can still keep what the browser receives (the developer tools save any
  response; the decrypted review model is in page memory; narration plays through the speakers). The container makes a
  response saved from the network panel useless by itself; it is obfuscation, not DRM. The building, props and code stay open.
- The building model `assets/level/clinical.glb` is NOT in the default list (the review named it as an example of what is open);
  to gate it too, set `OVERLORD_GATED_PATHS` with `/assets/level/` added, and re-run the checks below, because the first visit
  then needs a signed-in session before the building loads.
- Checks: `node --test server/gated.test.mjs` (6 tests, gate off and on, cookie and bearer, listing, review container);
  against a running instance: `node tools/ops/gated_check.mjs BASE_URL ACCOUNT.json` (12 lines; exits 1 when the gate is off).
- Not deployed. The lead decides whether staging runs with the flag.
