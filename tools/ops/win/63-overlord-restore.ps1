# Restore Overlord accounts and saves from a backup made by 62-overlord-backup.ps1.
#
# Nothing is ever deleted by a restore: whatever is in place is moved aside to
# <data>.pre-restore-<stamp> (whole instance) or <data>\pre-restore\ (one save)
# and the script says where.
#
#   -Instance staging|live    which instance (required)
#   -Backup latest|<folder>   which dated folder under D:\backups\overlord-data\<instance>  (default latest)
#   -List                     show the backups there are, restore nothing
#   -To <folder>              copy the backup into a scratch folder and verify it; the running instance is not touched
#   -SaveOf <username> -Slot world|app
#                             restore ONE person's save and leave everyone else's as it is. The service keeps
#                             running; that person's device will be told its copy is older or newer on its next save.
#   -ConfirmLive              required for an in-place restore of the LIVE instance
#
# A whole-instance restore stops the instance's task, swaps the data directory,
# starts the task and asks /api/sync/health whether it is back. Sessions go back
# to the backup too: anyone who signed in after the backup signs in again.
param(
  [Parameter(Mandatory=$true)][ValidateSet('staging','live')][string]$Instance,
  [string]$Backup = 'latest',
  [string]$BackupRoot = 'D:\backups\overlord-data',
  [switch]$List,
  [string]$To = '',
  [string]$SaveOf = '',
  [ValidateSet('world','app')][string]$Slot = 'world',
  [switch]$ConfirmLive
)
$ErrorActionPreference = 'Stop'
function Fail($m) { "RESTORE REFUSED: $m"; "RESULT=FAIL"; exit 1 }
$cfg = @{
  live    = @{ data = 'C:\overlord-data';         task = 'OverlordWorld';   port = 8800 }
  staging = @{ data = 'C:\overlord-staging-data'; task = 'OverlordStaging'; port = 8810 }
}[$Instance]
$dir = Join-Path $BackupRoot $Instance
if (-not (Test-Path $dir)) { Fail "no backups for $Instance under $dir" }
$all = Get-ChildItem $dir -Directory | Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}_\d{6}$' } | Sort-Object Name -Descending
if ($List) {
  foreach ($b in $all) {
    $m = Get-Content (Join-Path $b.FullName 'MANIFEST.json') -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json
    "BACKUP=$($b.Name)  files=$($m.fileCount)  bytes=$($m.bytes)  method=$($m.method)"
  }
  "COUNT=$($all.Count)"; exit 0
}
$pick = if ($Backup -eq 'latest') { $all | Select-Object -First 1 } else { $all | Where-Object { $_.Name -eq $Backup } }
if (-not $pick) { Fail "no backup named '$Backup' for $Instance" }
$from = $pick.FullName
"FROM=$from"

# ---- the backup must match its own manifest before it is trusted ----
$manifest = Get-Content (Join-Path $from 'MANIFEST.json') -Raw | ConvertFrom-Json
$bad = 0; $n = 0
foreach ($p in $manifest.files.PSObject.Properties) {
  $f = Join-Path $from $p.Name; $n++
  if (-not (Test-Path -LiteralPath $f)) { $bad++; continue }
  if ((Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash.ToLower() -ne $p.Value.sha256) { $bad++ }
}
if ($bad -gt 0) { Fail "$bad of $n files in the backup do not match its manifest; it is damaged" }
"BACKUP_VERIFIED=$n files match the manifest (taken $($manifest.takenAt), $($manifest.method))"

function Copy-Backup($src, $dst) {
  New-Item -ItemType Directory -Force -Path $dst | Out-Null
  & robocopy $src $dst /E /COPY:DAT /DCOPY:T /R:1 /W:1 /XF MANIFEST.json /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { Fail "robocopy failed with $LASTEXITCODE" }
}
function Verify-Copy($dst) {
  $wrong = 0
  foreach ($p in $manifest.files.PSObject.Properties) {
    $f = Join-Path $dst $p.Name
    if (-not (Test-Path -LiteralPath $f) -or (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash.ToLower() -ne $p.Value.sha256) { $wrong++ }
  }
  return $wrong
}

# ---- scratch restore: the instance is not touched ----
if ($To) {
  if ((Test-Path $To) -and (Get-ChildItem $To -Force | Measure-Object).Count -gt 0) { Fail "$To exists and is not empty" }
  foreach ($c in $cfg.data, 'C:\overlord-data', 'C:\overlord-staging-data') { if ($To.TrimEnd('\') -ieq $c) { Fail "-To must be a scratch folder, not a data directory" } }
  Copy-Backup $from $To
  $w = Verify-Copy $To
  if ($w) { Fail "$w files differ after the copy" }
  "SCRATCH=$To holds the backup, $n files verified. Nothing else was changed."
  "RESULT=PASS"; exit 0
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'

# ---- one person's save ----
if ($SaveOf) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $id = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($SaveOf.Trim().ToLowerInvariant())) | ForEach-Object { $_.ToString('x2') })
  $rel = "saves\${id}__$Slot.json"
  $src = Join-Path $from $rel
  if (-not (Test-Path -LiteralPath $src)) { Fail "the backup has no $Slot save for that username" }
  $dst = Join-Path $cfg.data $rel
  if (Test-Path -LiteralPath $dst) {
    $aside = Join-Path $cfg.data "pre-restore\$stamp"
    New-Item -ItemType Directory -Force -Path $aside | Out-Null
    Move-Item -LiteralPath $dst -Destination (Join-Path $aside (Split-Path $rel -Leaf))
    "ASIDE=the save that was in place is now in $aside"
  }
  New-Item -ItemType Directory -Force -Path (Split-Path $dst) | Out-Null
  Copy-Item -LiteralPath $src -Destination $dst
  if ((Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash.ToLower() -ne $manifest.files.$rel.sha256) { Fail 'the restored save does not match the backup' }
  "RESTORED=the $Slot save of that account, from $($pick.Name). No other file was changed and the service was not restarted."
  "RESULT=PASS"; exit 0
}

# ---- whole instance, in place ----
if ($Instance -eq 'live' -and -not $ConfirmLive) { Fail 'an in-place restore of the LIVE instance needs -ConfirmLive. Use -To <scratch folder> to look at a backup without touching anything.' }
$data = $cfg.data
Stop-ScheduledTask -TaskName $cfg.task -ErrorAction SilentlyContinue
foreach ($i in 1..15) { if (-not (Get-NetTCPConnection -LocalPort $cfg.port -State Listen -ErrorAction SilentlyContinue)) { break }; Start-Sleep -Seconds 1 }
if (Get-NetTCPConnection -LocalPort $cfg.port -State Listen -ErrorAction SilentlyContinue) { Start-ScheduledTask -TaskName $cfg.task; Fail "the $Instance server did not stop; nothing was changed" }
$aside = "$data.pre-restore-$stamp"
try {
  if (Test-Path $data) { Rename-Item $data (Split-Path $aside -Leaf); "ASIDE=what was in place is now $aside (delete it by hand once the restore is confirmed)" }
  Copy-Backup $from $data
  icacls $data /inheritance:r /grant 'SYSTEM:(OI)(CI)F' /grant 'Administrators:(OI)(CI)F' | Out-Null
  $w = Verify-Copy $data
  if ($w) { throw "$w files differ after the copy" }
  # Verified first, then: the deploy history belongs to the box, not to the backup's moment, so the
  # current one is carried over and the restore is written into it.
  if (Test-Path "$aside\deploy-history.log") { Copy-Item "$aside\deploy-history.log" "$data\deploy-history.log" -Force }
  Add-Content -Path "$data\deploy-history.log" -Value ("{0}  RESTORE of accounts and saves from {1} (previous data kept at {2})" -f (Get-Date -Format 's'), $pick.Name, $aside)
  "RESTORED=$data from $($pick.Name), $n files verified"
} catch {
  "RESTORE_ERROR=$($_.Exception.Message)"
  if (Test-Path $aside) {
    if (Test-Path $data) { Rename-Item $data ((Split-Path $data -Leaf) + ".failed-restore-$stamp") }
    Rename-Item $aside (Split-Path $data -Leaf)
    "PUT_BACK=the data that was in place before the restore is in place again"
  }
  Start-ScheduledTask -TaskName $cfg.task
  "RESULT=FAIL"; exit 1
}
Start-ScheduledTask -TaskName $cfg.task
$h = $null
foreach ($i in 1..30) { try { $h = Invoke-RestMethod -UseBasicParsing -TimeoutSec 3 "http://127.0.0.1:$($cfg.port)/api/sync/health"; if ($h) { break } } catch { Start-Sleep -Seconds 1 } }
if (-not $h) { "RUNTIME=the $Instance server did not answer after the restore"; "RESULT=FAIL"; exit 1 }
"RUNTIME=$Instance answering, commit $($h.commit), $($h.users) account(s)"
"RESULT=PASS"
