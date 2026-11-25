# Nightly backup of Overlord accounts and saves, both instances, to D:.
#
#   C:\overlord-data          (live)     ->  D:\backups\overlord-data\live\<yyyy-MM-dd_HHmmss>\
#   C:\overlord-staging-data  (staging)  ->  D:\backups\overlord-data\staging\<yyyy-MM-dd_HHmmss>\
#
# Consistency. The server writes every file through a temporary file and a
# rename, so a single file is never half-written; what a plain copy can get
# wrong is the SET (users.json from one moment, a save from a later one). So
# the copy is taken from a Volume Shadow Copy of C: -- one frozen instant for
# every file -- without stopping either service. If a shadow copy cannot be
# made, the fallback is a "settled copy": copy, hash source and copy, and
# repeat until two passes agree; the method used is written in the manifest.
#
# Every backup folder carries MANIFEST.json (instance, time, method, file
# count, bytes, sha256 of every file) and is verified against it before the
# run reports success. The contents are never printed or parsed here.
#
# Retention: the backups of the 14 most recent days that have one are kept;
# older dated folders are removed. Only folders this script named are touched.
#
#   -Install     register the nightly task OverlordBackup (03:40, SYSTEM)
#   -Uninstall   remove that task (backups already taken stay on D:)
#   -Instances   live,staging (default) or one of them
#   -Keep        days to keep (default 14)
#
# Run by hand:  powershell -NoProfile -ExecutionPolicy Bypass -File C:\3080-hub\win\62-overlord-backup.ps1
# Restore:      63-overlord-restore.ps1
param(
  [string[]]$Instances = @('live','staging'),
  [string]$Dest = 'D:\backups\overlord-data',
  [int]$Keep = 14,
  [switch]$Install,
  [switch]$Uninstall,
  [switch]$NoShadow
)
$ErrorActionPreference = 'Stop'
$taskName = 'OverlordBackup'
$self = 'C:\3080-hub\win\62-overlord-backup.ps1'
$sources = @{ live = 'C:\overlord-data'; staging = 'C:\overlord-staging-data' }

if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
  "UNINSTALLED=$taskName (existing backups under $Dest are kept)"; "RESULT=PASS"; exit 0
}
if ($Install) {
  if (-not (Test-Path $self)) { throw "expected this script at $self" }
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
  $act = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File $self"
  $trg = New-ScheduledTaskTrigger -Daily -At '03:40'
  $prn = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
  $set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
  Register-ScheduledTask -TaskName $taskName -Action $act -Trigger $trg -Principal $prn -Settings $set `
    -Description 'Overlord accounts and saves: nightly copy to D: (14 days kept)' | Out-Null
  "INSTALLED=$taskName daily 03:40 as SYSTEM, StartWhenAvailable (runs after boot if the box was off at 03:40)"
  "RESULT=PASS"; exit 0
}

New-Item -ItemType Directory -Force -Path $Dest | Out-Null
# Password hashes and saves: keep the backup as closed as the original.
icacls $Dest /inheritance:r /grant 'SYSTEM:(OI)(CI)F' /grant 'Administrators:(OI)(CI)F' | Out-Null
$log = Join-Path $Dest 'backup.log'
function Log($line) { Add-Content -Path $log -Value ("{0}  {1}" -f (Get-Date -Format 's'), $line); $line }

function Hash-Tree($root) {
  $out = @{}
  if (-not (Test-Path $root)) { return $out }
  $rootFull = (Get-Item -LiteralPath $root).FullName.TrimEnd('\')
  Get-ChildItem -LiteralPath $root -Recurse -File -Force | ForEach-Object {
    $rel = $_.FullName.Substring($rootFull.Length + 1)
    if ($rel -ne 'MANIFEST.json' -and $rel -notlike '*.tmp') {
      $out[$rel] = @{ sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLower(); bytes = $_.Length }
    }
  }
  return $out
}
function Same-Tree($a, $b) {
  if ($a.Count -ne $b.Count) { return $false }
  foreach ($k in $a.Keys) { if (-not $b.ContainsKey($k) -or $b[$k].sha256 -ne $a[$k].sha256) { return $false } }
  return $true
}
function Copy-Tree($from, $to) {
  New-Item -ItemType Directory -Force -Path $to | Out-Null
  # /XF *.tmp: a write in flight. robocopy exit codes below 8 are success.
  & robocopy $from $to /E /COPY:DAT /DCOPY:T /R:1 /W:1 /XF *.tmp /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed with $LASTEXITCODE copying $from" }
}

# ---- one shadow copy of C: for the whole run ----
$shadow = $null; $link = $null; $method = 'settled-copy'
if (-not $NoShadow) {
  try {
    $r = (Get-WmiObject -List Win32_ShadowCopy).Create('C:\', 'ClientAccessible')
    if ($r.ReturnValue -ne 0) { throw "Win32_ShadowCopy.Create returned $($r.ReturnValue)" }
    $shadow = Get-WmiObject Win32_ShadowCopy | Where-Object { $_.ID -eq $r.ShadowID }
    $link = "C:\hub\vss-overlord-$PID"
    New-Item -ItemType Directory -Force -Path 'C:\hub' | Out-Null
    cmd /c "mklink /d $link $($shadow.DeviceObject)\" | Out-Null
    if (-not (Test-Path "$link\Windows")) { throw 'the shadow copy did not mount' }
    $method = 'vss-shadow-copy'
    Log "SHADOW=created $($shadow.ID)"
  } catch {
    Log "WARN=no shadow copy ($($_.Exception.Message)); falling back to a settled copy"
    if ($link -and (Test-Path $link)) { cmd /c "rmdir $link" | Out-Null }
    if ($shadow) { $shadow.Delete() }
    $shadow = $null; $link = $null
  }
}

$failed = $false
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
try {
  foreach ($inst in $Instances) {
    if (-not $sources.ContainsKey($inst)) { Log "SKIP=$inst is not an instance this script knows"; continue }
    $src = $sources[$inst]
    if (-not (Test-Path $src)) { Log "SKIP=$inst has no data directory at $src"; continue }
    $target = Join-Path (Join-Path $Dest $inst) $stamp
    try {
      if ($method -eq 'vss-shadow-copy') {
        $snap = Join-Path $link $src.Substring(3)
        Copy-Tree $snap $target
        $want = Hash-Tree $snap
      } else {
        $want = $null
        foreach ($try in 1..4) {
          $before = Hash-Tree $src
          Remove-Item $target -Recurse -Force -ErrorAction SilentlyContinue
          Copy-Tree $src $target
          $after = Hash-Tree $src
          if (Same-Tree $before $after) { $want = $after; break }
          Start-Sleep -Seconds 2
        }
        if (-not $want) { throw 'the data kept changing through four passes; no settled copy' }
      }
      $got = Hash-Tree $target
      if (-not (Same-Tree $want $got)) { throw 'the copy does not match the snapshot it was taken from' }
      $bytes = 0; foreach ($k in $got.Keys) { $bytes += $got[$k].bytes }
      $files = @{}; foreach ($k in ($got.Keys | Sort-Object)) { $files[$k] = $got[$k] }
      $manifest = [ordered]@{ instance = $inst; source = $src; takenAt = (Get-Date -Format 's'); method = $method
                              fileCount = $got.Count; bytes = $bytes; host = $env:COMPUTERNAME; files = $files }
      Set-Content -Path (Join-Path $target 'MANIFEST.json') -Value ($manifest | ConvertTo-Json -Depth 5) -Encoding Ascii
      Log "BACKUP_OK=$inst -> $target ($($got.Count) files, $bytes bytes, $method, verified)"

      # ---- retention: the $Keep most recent days that have a backup ----
      $all = Get-ChildItem (Join-Path $Dest $inst) -Directory | Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}_\d{6}$' } | Sort-Object Name -Descending
      $days = $all | ForEach-Object { $_.Name.Substring(0,10) } | Select-Object -Unique | Select-Object -First $Keep
      foreach ($d in $all) {
        if ($days -notcontains $d.Name.Substring(0,10)) { Remove-Item $d.FullName -Recurse -Force; Log "PRUNED=$inst $($d.Name) (older than the $Keep most recent backup days)" }
      }
      Log "KEPT=$inst $((Get-ChildItem (Join-Path $Dest $inst) -Directory | Measure-Object).Count) backup(s) over $($days.Count) day(s)"
    } catch {
      $failed = $true
      Log "BACKUP_FAIL=$inst $($_.Exception.Message)"
    }
  }
} finally {
  if ($link -and (Test-Path $link)) { cmd /c "rmdir $link" | Out-Null }
  if ($shadow) { $shadow.Delete(); Log 'SHADOW=deleted' }
}
$state = [ordered]@{ lastRun = (Get-Date -Format 's'); ok = (-not $failed); method = $method; instances = $Instances }
Set-Content -Path (Join-Path $Dest 'last-run.json') -Value ($state | ConvertTo-Json) -Encoding Ascii
if ($failed) { Log 'RESULT=FAIL'; exit 1 }
Log 'RESULT=PASS'
