# STAGING instance of the Overlord institute on this box: a second checkout, a
# second data directory, a second boot task and its own two ports, deployed
# from branch pilot/integration. A parameterized copy of 60-overlord-service.ps1
# with EVERY guard kept (un-shallow, mirror-first, live commit backed up,
# descendant-only unless -AllowRollback, no silent discard of local changes,
# rollback tag + history log, runtime commit check).
#
#                 live (60-...)              staging (this script)
#   checkout      C:\overlord-next           C:\overlord-staging
#   data          C:\overlord-data           C:\overlord-staging-data
#   task          OverlordWorld              OverlordStaging
#   ports         8800 / 8801                8810 / 8811
#   firewall      overlord-8800/8801         overlord-staging-8810/8811   (same scope: LAN + tailnet)
#   branch        overlord/integration       pilot/integration (or -Branch)
#   certificates  the same two files, picked by SNI the same way
#
# What is different, and why:
#
#   * NO machine-level environment variables. The live task reads OVERLORD_*
#     from the Machine environment, and a second instance writing them would
#     repoint the live one at its next restart. Staging gets its settings from
#     a launcher (C:\hub\overlord-staging-launch.mjs) that this script writes:
#     it clears every inherited OVERLORD_* variable, sets its own, and imports
#     the checkout's server. One node process, nothing shared with live.
#   * This script refuses to run if any of its names or ports equal the live
#     ones, so a typo cannot aim it at the live instance.
#   * -ContentSet says what the static half serves:
#         checkout   the whole checkout (minus the server's own deny list)
#         export     a folder built by tools\pilot_export.mjs, holding only the
#                    files cleared for the pilot (roadmap R7)
#         auto       export when the tool exists in the deployed commit and
#                    builds, otherwise checkout with a WARN line
#     The server reports which one on /api/sync/health (content.set), and the
#     deploy fails if what is running is not what was asked for.
#   * The checkout is cloned with core.autocrlf=false, so the bytes served are
#     the bytes committed (the live checkout has CRLF line endings).
#
# Run:  powershell -NoProfile -ExecutionPolicy Bypass -File C:\3080-hub\win\61-overlord-staging.ps1
#       ... -Commit pilot-rc/20261123-0900        an exact commit or tag
#       ... -ContentSet export                    serve the pilot export
#       ... -AllowRollback                        go backwards, said out loud
# Undo: ... -Remove      (stops and unregisters the task, removes the two
#       firewall rules and the launcher; leaves the checkout and the data
#       directory in place and says where they are)

param(
  # Branch to deploy from.
  [string]$Branch = 'pilot/integration',
  # What the static half serves: checkout | export | auto. See the header.
  [ValidateSet('checkout','export','auto')][string]$ContentSet = 'checkout',
  # open: anyone who can reach the page can create an account. closed: only accounts that already exist.
  [ValidateSet('open','closed')][string]$Registration = 'open',
  # Set when a local reverse proxy (Tailscale Funnel or Serve) is in front, so sign-in limits use the forwarded address.
  [switch]$TrustProxy,
  # on: offer the DEMONSTRATION exam form (questions not yet faculty-reviewed) on this instance, so the owner can review the
  # practice exam before any student is invited. Set through the launcher for this instance only; the export's own
  # data\world\pilot.json is not changed. The form keeps its on-screen label. Refused together with -TrustProxy (the
  # public-address deploy): external access needs the demonstration form off unless the owner decides otherwise.
  [ValidateSet('on','off')][string]$DemoExam = 'off',
  # Asset folders (characters, people, patient models, garments, narration, review) need a signed-in session when 'on'.
  [ValidateSet('on','off')][string]$GatedAssets = 'off',
  # Remove the staging service (task, firewall rules, launcher). Leaves checkout and data.
  [switch]$Remove,
  # Exact commit to serve. Default: the branch tip from the chosen source,
  # which is still subject to the descendant guard below.
  [string]$Commit = '',
  # Permit a target that is NOT a descendant of what is currently live. This is
  # the switch that makes a rollback possible, and it is the switch whose
  # absence makes a silent regression impossible.
  [switch]$AllowRollback,
  # Permit resetting over local modifications to tracked files in the checkout.
  [switch]$DiscardLocalChanges
)

$ErrorActionPreference = 'Stop'
if ($DemoExam -eq 'on' -and $TrustProxy) { throw 'DEPLOY REFUSED: -DemoExam on is for the review by the owner on the home network. It cannot be combined with -TrustProxy (the deploy for a public address). Deploy with -DemoExam off for external access.' }

# git writes progress to stderr. With ErrorActionPreference 'Stop' PowerShell
# turns that into a thrown NativeCommandError even on success, so git runs
# under 'Continue' and is judged by $LASTEXITCODE instead.
function Invoke-Git { $ErrorActionPreference = 'Continue'; & $git @args 2>&1 | Out-String }
function Git-Ok { $ErrorActionPreference = 'Continue'; & $git @args 2>&1 | Out-Null; return ($LASTEXITCODE -eq 0) }
function Fail($msg) { throw "DEPLOY REFUSED: $msg" }

$repo      = 'https://github.com/01morris01/CRNA-Overlord-V2.git'
$branch    = $Branch
$dest      = 'C:\overlord-staging'
$data      = 'C:\overlord-staging-data'
$exportDir = 'C:\overlord-staging-export'
$protectedDir = 'C:\overlord-staging-protected'
$protected = ''
$launcher  = 'C:\hub\overlord-staging-launch.mjs'
$mirror    = 'C:\backups\overlord-next\mirror.git'
$name      = 'OverlordStaging'
$port      = 8810
$httpsPort = 8811
$fwPrefix  = 'overlord-staging'

# ---- this script must never be able to touch the live instance ----
$liveNames = @('C:\overlord-next','C:\overlord-data','OverlordWorld','8800','8801')
foreach ($v in @($dest,$data,$exportDir,$protectedDir,$name,"$port","$httpsPort")) {
    if ($liveNames -contains $v) { throw "DEPLOY REFUSED: '$v' belongs to the live instance. This script is for staging only." }
}

if ($Remove) {
    Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
    foreach ($p in @($port, $httpsPort)) { Remove-NetFirewallRule -Name "$fwPrefix-$p" -ErrorAction SilentlyContinue }
    Remove-Item $launcher -Force -ErrorAction SilentlyContinue
    "REMOVED=task $name, firewall rules $fwPrefix-$port and $fwPrefix-$httpsPort, launcher $launcher"
    "KEPT=$dest (checkout), $data (staging accounts and saves), $exportDir (export, if any). Delete them by hand if they are no longer wanted."
    "RESULT=PASS"
    exit 0
}
$tsCert    = 'C:\jarvis-hub\data\tls\tailscale\cert.pem'
$tsKey     = 'C:\jarvis-hub\data\tls\tailscale\key.pem'
$lanCert   = 'C:\jarvis-hub\data\tls\cert.pem'
$lanKey    = 'C:\jarvis-hub\data\tls\key.pem'

$git = @('C:\Program Files\Git\cmd\git.exe','C:\Program Files\Git\bin\git.exe') |
       Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $git) { throw 'git.exe not found' }
$node = 'C:\Program Files\nodejs\node.exe'
if (-not (Test-Path $node)) { throw 'node.exe not found' }

# ---- the data directory, first, because the deploy log lives in it ----
# Password hashes and everyone's saved work. No reason for other local accounts
# to read them, and the default ACL on a directory created at the root of C:
# grants Users read. Break inheritance and keep it to SYSTEM and Administrators.
$fresh = -not (Test-Path $data)
New-Item -ItemType Directory -Force -Path $data | Out-Null
icacls $data /inheritance:r /grant 'SYSTEM:(OI)(CI)F' /grant 'Administrators:(OI)(CI)F' | Out-Null
if ($fresh) { "DATA=created $data" } else { "DATA=kept $data (existing accounts and saves untouched)" }
$histLog = Join-Path $data 'deploy-history.log'
function Note($line) { Add-Content -Path $histLog -Value ("{0}  {1}" -f (Get-Date -Format 's'), $line) }

# ---- find the checkout, or make one ----
$cloned = $false
if (-not (Test-Path "$dest\.git")) {
    # Prefer the mirror: it is the only source that has work which was never
    # pushed, and it is local, so there is no network in the critical path.
    if (Test-Path $mirror) {
        Invoke-Git clone --quiet -c core.autocrlf=false --branch $branch $mirror $dest | Out-Null
        if ($LASTEXITCODE -ne 0) { Fail "clone from the local mirror failed ($LASTEXITCODE)" }
        "CLONED=$dest (from the local mirror)"
    } else {
        Invoke-Git clone --quiet -c core.autocrlf=false --branch $branch --single-branch $repo $dest | Out-Null
        if ($LASTEXITCODE -ne 0) { Fail "clone from origin failed ($LASTEXITCODE)" }
        "CLONED=$dest (from origin; no local mirror present)"
    }
    $cloned = $true
}

# ---- 1. un-shallow, so ancestry can be trusted ----
# Every guard below asks "is X an ancestor of Y". In a --depth 1 clone the
# answer is whatever the truncated graph happens to say, which is not an
# answer. Un-shallowing once costs about 380 MB and makes the guards real.
if (Test-Path "$dest\.git\shallow") {
    $src = if (Test-Path $mirror) { $mirror } else { $repo }
    Invoke-Git -C $dest fetch --unshallow $src "+refs/heads/*:refs/remotes/deploysrc/*" | Out-Null
    if (Test-Path "$dest\.git\shallow") { Fail "could not un-shallow the checkout from $src" }
    "UNSHALLOWED=yes (from $src)"
} else {
    "UNSHALLOWED=already full history"
}
"DEPTH=$((Invoke-Git -C $dest rev-list --count HEAD).Trim()) commits on HEAD"

# ---- 2. where the target comes from ----
$live = (Invoke-Git -C $dest rev-parse HEAD).Trim()
if ($live -notmatch '^[0-9a-f]{40}$') { Fail "could not read the live commit in $dest" }
"LIVE=$live"

$usedSource = ''
if (Test-Path $mirror) {
    Invoke-Git -C $dest fetch --quiet $mirror "+refs/heads/${branch}:refs/remotes/mirror/${branch}" | Out-Null
    if ($LASTEXITCODE -eq 0) { $usedSource = 'mirror' }
    # Release-candidate tags and every other branch tip, so -Commit can name a tag or a commit on another branch.
    Invoke-Git -C $dest fetch --quiet $mirror "+refs/heads/*:refs/remotes/mirror/*" "+refs/tags/*:refs/tags/*" | Out-Null
}
if (-not $usedSource) {
    Invoke-Git -C $dest fetch --quiet origin "+refs/heads/${branch}:refs/remotes/origin/${branch}" | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail "no usable source: the mirror did not answer and the fetch from origin failed" }
    $usedSource = 'origin'
}
$srcRef = if ($usedSource -eq 'mirror') { "refs/remotes/mirror/$branch" } else { "refs/remotes/origin/$branch" }
$srcTip = (Invoke-Git -C $dest rev-parse $srcRef).Trim()
"SOURCE=$usedSource  TIP=$srcTip"

# If the mirror answered but is behind what is already live, say so loudly
# rather than quietly offering a stale tip as the target.
if (($usedSource -eq 'origin') -and (Test-Path $mirror)) {
    "WARN=the local mirror exists but could not be fetched from; falling back to origin, which may be behind"
}

# ---- 3. resolve and sanity-check the target ----
if ($Commit) {
    $target = (Invoke-Git -C $dest rev-parse "$Commit^{commit}").Trim()
    if ($LASTEXITCODE -ne 0 -or $target -notmatch '^[0-9a-f]{40}$') {
        Fail "the requested commit '$Commit' is not in $dest after fetching from $usedSource"
    }
} else {
    $target = $srcTip
}
"TARGET=$target"

# ---- 4. the live commit must exist in a backup before it is overwritten ----
# This is the guard that makes the deploy non-destructive in the strong sense:
# whatever is being replaced can still be fetched back from somewhere else.
if ($target -ne $live) {
    if (Test-Path $mirror) {
        $inMirror = Git-Ok -C $mirror cat-file -e "$live^{commit}"
        if (-not $inMirror) {
            Fail @"
the commit currently being served ($live) is NOT in the mirror at $mirror,
so replacing it would leave no copy of it anywhere on this box.
Refresh the mirror from the Mac first:  ./refresh-box-mirror.sh
"@
        }
        "BACKED_UP=live commit $($live.Substring(0,7)) is present in the mirror"
    } else {
        Fail "no mirror at $mirror, so the live commit $live has no backup on this box. Run refresh-box-mirror.sh from the Mac first."
    }
}

# ---- 5. the target must be a descendant of what is live ----
if ($target -eq $live) {
    "MOVE=none (already serving the target)"
} elseif (Git-Ok -C $dest merge-base --is-ancestor $live $target) {
    $n = (Invoke-Git -C $dest rev-list --count "$live..$target").Trim()
    "MOVE=forward $n commit(s)"
} elseif ($AllowRollback) {
    $behind = (Invoke-Git -C $dest rev-list --count "$target..$live").Trim()
    "MOVE=ROLLBACK by $behind commit(s) -- allowed because -AllowRollback was passed"
    Note "ROLLBACK ALLOWED from $live to $target ($behind commits discarded from the live checkout)"
} else {
    $behind = (Invoke-Git -C $dest rev-list --count "$target..$live").Trim()
    Fail @"
the target is NOT a descendant of what is live.
  live:   $live
  target: $target  (from $usedSource)
Deploying it would drop $behind commit(s) that are currently being served.
This is exactly the silent regression this guard exists to stop.
If the live work is only on the Mac, push it to the mirror first:
  ./refresh-box-mirror.sh
If you really mean to go backwards, re-run with -AllowRollback.
"@
}

# ---- 6. local modifications ----
$dirty = (Invoke-Git -C $dest status --porcelain --untracked-files=no).Trim()
if ($dirty -and -not $DiscardLocalChanges) {
    Fail @"
the checkout has local modifications to tracked files:
$dirty
A deploy would discard them. Re-run with -DiscardLocalChanges if that is what you want.
"@
}
if ($dirty) { "DIRTY=discarding local modifications because -DiscardLocalChanges was passed" }

# ---- 7. rollback point, then move ----
Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if ($target -ne $live) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    Invoke-Git -C $dest tag -f "deploy/prev-$stamp" $live | Out-Null
    Note "DEPLOY from $live to $target (source=$usedSource, tag=deploy/prev-$stamp)"
    "ROLLBACK_POINT=deploy/prev-$stamp -> $live  (logged in $histLog)"
    Invoke-Git -C $dest checkout -B $branch $target | Out-Null
    Invoke-Git -C $dest reset --hard $target | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail "reset to $target failed ($LASTEXITCODE)" }
} else {
    Invoke-Git -C $dest checkout -B $branch $target | Out-Null
    Note "DEPLOY no-op, already at $target (source=$usedSource)"
}
$now = (Invoke-Git -C $dest rev-parse HEAD).Trim()
if ($now -ne $target) { Fail "after the reset the checkout is at $now, not $target" }
"HEAD=$($now.Substring(0,7))"
"BRANCH=$((Invoke-Git -C $dest rev-parse --abbrev-ref HEAD).Trim())"
"SIZE=$([math]::Round((Get-ChildItem $dest -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum/1MB,0)) MB"

$entry = "$dest\server\overlord-server.mjs"
if (-not (Test-Path $entry)) { Fail "server not found at $entry -- is the branch current?" }

# The old layout copied a static server in beside the checkout. Leaving it
# would be a second, stale entry point for someone to start by mistake.
Remove-Item "$dest\_serve.mjs" -Force -ErrorAction SilentlyContinue

# A deploy that strips .git would leave the server with nothing to report, so
# write the commit down as well. The server prefers .git over this file.
Set-Content -Path (Join-Path $dest 'VERSION') -Value $now -Encoding Ascii -NoNewline

$users = if (Test-Path "$data\users.json") { (Get-Content "$data\users.json" -Raw | ConvertFrom-Json).PSObject.Properties.Name.Count } else { 0 }
"ACCOUNTS=$users (staging accounts; throwaway)"

# ---- what the static half serves ----
$root = $dest
$served = 'checkout'
$exportTool = Join-Path $dest 'tools\pilot_export.mjs'
if ($ContentSet -ne 'checkout') {
    if (Test-Path $exportTool) {
        $new = "$exportDir.new"
        Remove-Item $new -Recurse -Force -ErrorAction SilentlyContinue
        $env:PILOT_EXPORT_OUT = $new
        $ErrorActionPreference = 'Continue'
        Push-Location $dest
        # Answer keys and the full manifest are written OUTSIDE the served folder (the server releases keys through
        # /api/pilot/key only). An export tool that predates --protected ignores it and leaves nothing there.
        $protNew = "$protectedDir.new"
        Remove-Item $protNew -Recurse -Force -ErrorAction SilentlyContinue
        $exportLog = & $node $exportTool $new --with-narration --protected $protNew 2>&1 | Out-String
        $exportCode = $LASTEXITCODE
        Pop-Location
        $ErrorActionPreference = 'Stop'
        $built = ($exportCode -eq 0) -and (Test-Path (Join-Path $new 'world\index.html'))
        if ($built) {
            if (-not ((Test-Path (Join-Path $new 'PILOT_EXPORT.json')) -or (Test-Path (Join-Path $new 'pilot-export.json')))) {
                # The server detects an export by its manifest. If the tool did not write one, write the plain facts.
                $n = (Get-ChildItem $new -Recurse -File | Measure-Object).Count
                Set-Content -Path (Join-Path $new 'PILOT_EXPORT.json') -Encoding Ascii -Value ('{"commit":"' + $now + '","builtAt":"' + (Get-Date -Format 's') + '","fileCount":' + $n + ',"writtenBy":"61-overlord-staging.ps1"}')
            }
            Set-Content -Path (Join-Path $new 'VERSION') -Value $now -Encoding Ascii -NoNewline
            Remove-Item $exportDir -Recurse -Force -ErrorAction SilentlyContinue
            Rename-Item $new (Split-Path $exportDir -Leaf)
            $root = $exportDir; $served = 'pilot-export'
            Remove-Item $protectedDir -Recurse -Force -ErrorAction SilentlyContinue
            if (Test-Path $protNew) {
                Rename-Item $protNew (Split-Path $protectedDir -Leaf)
                icacls $protectedDir /inheritance:r /grant 'SYSTEM:(OI)(CI)F' /grant 'Administrators:(OI)(CI)F' | Out-Null
                $protected = $protectedDir
                "PROTECTED=$protectedDir ($((Get-ChildItem (Join-Path $protectedDir 'answer-keys') -File -ErrorAction SilentlyContinue | Measure-Object).Count) answer keys and the manifest; not served, SYSTEM and Administrators only)"
            } else { "WARN=this commit's export tool keeps answer keys inside the served folder (it predates --protected)" }
            $leak = @(Get-ChildItem $exportDir -Recurse -File | Where-Object { $_.FullName -match '\\answer-keys\\' -or $_.Name -eq 'PILOT_EXPORT_MANIFEST.json' })
            if ($leak.Count -gt 0) { "WARN=$($leak.Count) answer key or manifest file(s) are inside the served folder; the server refuses them only from the commit that has server\pilot.mjs" }
            "EXPORT=built $exportDir ($((Get-ChildItem $exportDir -Recurse -File | Measure-Object).Count) files)"
        } else {
            "EXPORT_LOG=$($exportLog.Trim())"
            if ($ContentSet -eq 'export') { Note "EXPORT FAIL at $now"; Fail "tools\pilot_export.mjs did not produce an export with world\index.html (exit $exportCode). Nothing was started." }
            "WARN=the pilot export did not build; serving the WHOLE CHECKOUT instead (content set: checkout)"
        }
    } elseif ($ContentSet -eq 'export') {
        Fail "-ContentSet export was asked for but tools\pilot_export.mjs is not in commit $($now.Substring(0,7))."
    } else {
        "WARN=no tools\pilot_export.mjs in this commit; serving the WHOLE CHECKOUT (content set: checkout)"
    }
}
"CONTENT_SET=$served  ROOT=$root"

# ---- configuration: a launcher, not machine environment variables ----
# See the header. The launcher is the ONLY place staging's settings live.
$cfg = [ordered]@{
    OVERLORD_INSTANCE     = 'staging'
    OVERLORD_ROOT         = $root
    OVERLORD_DATA         = $data
    OVERLORD_PORT         = "$port"
    OVERLORD_HTTPS_PORT   = "$httpsPort"
    OVERLORD_COMMIT       = $now
    OVERLORD_BRANCH       = $branch
    OVERLORD_CONTENT_SET  = $served
    OVERLORD_REGISTRATION = $Registration
    OVERLORD_DEVICE_TESTS = '1'
}
if ($TrustProxy) { $cfg.OVERLORD_TRUST_PROXY = '1' }
if ($DemoExam -eq 'on') { $cfg.OVERLORD_ALLOW_DEMO_EXAM = '1' }
if ($GatedAssets -eq 'on') { $cfg.OVERLORD_GATED_ASSETS = '1' }
if ($protected) { $cfg.OVERLORD_PROTECTED = $protected }
if ((Test-Path $lanCert) -and (Test-Path $lanKey)) {
    $cfg.OVERLORD_TLS_CERT = $lanCert; $cfg.OVERLORD_TLS_KEY = $lanKey
    "TLS=self-signed certificate for the LAN address (default; browser warns unless trusted)"
} else { "TLS=NONE - no LAN certificate found" }
if ((Test-Path $tsCert) -and (Test-Path $tsKey)) {
    $cfg.OVERLORD_TLS_TAILNET_CERT = $tsCert; $cfg.OVERLORD_TLS_TAILNET_KEY = $tsKey
    "TLS_TAILNET=Let's Encrypt certificate, served for the .ts.net name (trusted, no warning)"
} else { "TLS_TAILNET=NONE - the tailnet path would warn" }
$json = ($cfg | ConvertTo-Json -Compress)
$entryJs = ($entry | ConvertTo-Json)
New-Item -ItemType Directory -Force -Path (Split-Path $launcher) | Out-Null
$lines = @(
  '// Written by 61-overlord-staging.ps1 on every deploy. Do not edit: edit the script and redeploy.',
  '// Staging must not inherit the live instance''s machine-level OVERLORD_* variables, so they are',
  '// cleared here and replaced with staging''s own before the server module is loaded.',
  'import { pathToFileURL } from ''node:url'';',
  'for (const k of Object.keys(process.env)) if (k.toUpperCase().startsWith(''OVERLORD_'')) delete process.env[k];',
  "Object.assign(process.env, $json);",
  "const entry = $entryJs;",
  'process.argv[1] = entry;',
  'await import(pathToFileURL(entry).href);'
)
Set-Content -Path $launcher -Value $lines -Encoding Ascii
"LAUNCHER=$launcher (registration=$Registration, trustProxy=$([bool]$TrustProxy))"
$machine = [Environment]::GetEnvironmentVariable('OVERLORD_ROOT','Machine')
"LIVE_ENV_UNTOUCHED=machine OVERLORD_ROOT is still $machine"

# ---- the boot task ----
Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
$act = New-ScheduledTaskAction -Execute $node -Argument $launcher -WorkingDirectory $dest
$trg = New-ScheduledTaskTrigger -AtStartup
$prn = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
         -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit 0
Register-ScheduledTask -TaskName $name -Action $act -Trigger $trg -Principal $prn -Settings $set `
  -Description 'Overlord institute STAGING: pilot candidate builds, throwaway accounts' | Out-Null
Start-ScheduledTask -TaskName $name

foreach ($p in @($port, $httpsPort)) {
  Remove-NetFirewallRule -Name "$fwPrefix-$p" -ErrorAction SilentlyContinue
  New-NetFirewallRule -Name "$fwPrefix-$p" -DisplayName "Overlord staging $p" -Enabled True `
    -Direction Inbound -Protocol TCP -LocalPort $p -Action Allow `
    -RemoteAddress '192.168.1.0/24','100.64.0.0/10' | Out-Null
}
"FIREWALL=$port,$httpsPort scoped to LAN + Tailscale"

$up = $false; $ups = $false
foreach ($i in 1..30) {
  Start-Sleep -Seconds 1
  $up  = [bool](Get-NetTCPConnection -LocalPort $port      -State Listen -ErrorAction SilentlyContinue)
  $ups = [bool](Get-NetTCPConnection -LocalPort $httpsPort -State Listen -ErrorAction SilentlyContinue)
  if ($up -and $ups) { break }
}
"TASK=$((Get-ScheduledTask -TaskName $name).State)"
"LISTENING_$port=$up"
"LISTENING_$httpsPort=$ups"

# ---- 8. the runtime check: is the thing now answering the thing we shipped? ----
# Everything above proves what is on disk. This proves what is in memory, which
# is the only claim worth making after a deploy.
$runtime = $null
foreach ($i in 1..20) {
  try {
    $runtime = Invoke-RestMethod -UseBasicParsing -TimeoutSec 5 "http://127.0.0.1:$port/api/sync/health"
    if ($runtime) { break }
  } catch { Start-Sleep -Seconds 1 }
}
if (-not $runtime) {
  "RUNTIME=NO ANSWER from http://127.0.0.1:$port/api/sync/health"
  Note "VERIFY FAIL: no answer from the health endpoint after deploying $now"
  "RESULT=FAIL"
  exit 1
}
"RUNTIME_COMMIT=$($runtime.commit)"
"RUNTIME_BRANCH=$($runtime.branch)"
"RUNTIME_STARTED=$($runtime.started)"
"RUNTIME_USERS=$($runtime.users)"
if (-not $runtime.commit) {
  "RUNTIME=the server did not report a commit -- it predates the version endpoint"
  Note "VERIFY FAIL: served build does not report a commit (expected $now)"
  "RESULT=FAIL"
  exit 1
}
if ($runtime.commit -ne $now) {
  "RUNTIME=MISMATCH: serving $($runtime.commit) but deployed $now"
  Note "VERIFY FAIL: runtime $($runtime.commit) != deployed $now"
  "RESULT=FAIL"
  exit 1
}
if ($runtime.branch -ne $branch) {
  "RUNTIME=MISMATCH: serving branch $($runtime.branch) but deployed $branch"
  Note "VERIFY FAIL: runtime branch $($runtime.branch) != $branch"
  "RESULT=FAIL"
  exit 1
}
# Which instance and which content set. A build that predates these fields cannot say; that is
# reported, not failed, because the commit and branch above already matched.
if ($null -eq $runtime.instance) {
  "RUNTIME_INSTANCE=not reported (this build predates the instance and content fields)"
  "WARN=the content set being served ($served) could not be confirmed from the running server"
} else {
  "RUNTIME_INSTANCE=$($runtime.instance)"
  "RUNTIME_CONTENT=$($runtime.content.set) ($($runtime.content.root))"
  "RUNTIME_REGISTRATION=$($runtime.registration)"
  "RUNTIME_DEMO_EXAM=$($runtime.demoExam) (asked for: $DemoExam)"
  if (($null -ne $runtime.demoExam) -and ([bool]$runtime.demoExam -ne ($DemoExam -eq 'on'))) { "RUNTIME=MISMATCH: demonstration exam is $($runtime.demoExam), asked for $DemoExam"; Note "VERIFY FAIL: demoExam $($runtime.demoExam) != $DemoExam"; "RESULT=FAIL"; exit 1 }
  if ($runtime.instance -ne 'staging') { "RUNTIME=MISMATCH: instance is $($runtime.instance), expected staging"; Note "VERIFY FAIL: instance $($runtime.instance)"; "RESULT=FAIL"; exit 1 }
  if ($runtime.content.set -ne $served) { "RUNTIME=MISMATCH: content set is $($runtime.content.set), expected $served"; Note "VERIFY FAIL: content set $($runtime.content.set) != $served"; "RESULT=FAIL"; exit 1 }
}
# The live instance must still be answering, on its own commit, after anything this script did.
try {
  $liveNow = Invoke-RestMethod -UseBasicParsing -TimeoutSec 5 "http://127.0.0.1:8800/api/sync/health"
  "LIVE_STILL=$($liveNow.commit) on $($liveNow.branch), $($liveNow.users) account(s)"
} catch { "WARN=the live instance on 8800 did not answer after the staging deploy" }
Note "VERIFY OK: serving $now on $branch, content set $served"
"RESULT=PASS"
