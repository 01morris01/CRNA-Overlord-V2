# Remove ONE account and its saves from the STAGING instance. Staging only: the
# data directory is fixed below and this script has no parameter that changes it.
# Used by the restore drill ("lose" an account, then get it back from backup)
# and to clear test accounts. The server keeps accounts in memory, so the
# staging task is stopped, the files are edited, and the task is started again.
param([Parameter(Mandatory=$true)][string]$Username)
$ErrorActionPreference = 'Stop'
$data = 'C:\overlord-staging-data'; $task = 'OverlordStaging'; $port = 8810
$id = $Username.Trim().ToLowerInvariant()
$usersFile = Join-Path $data 'users.json'
$users = Get-Content $usersFile -Raw | ConvertFrom-Json
if (-not ($users.PSObject.Properties.Name -contains $id)) { "NOT_FOUND=no staging account '$id'"; "RESULT=FAIL"; exit 1 }
Stop-ScheduledTask -TaskName $task
foreach ($i in 1..15) { if (-not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) { break }; Start-Sleep -Seconds 1 }
$users.PSObject.Properties.Remove($id)
$json = if (($users.PSObject.Properties | Measure-Object).Count -eq 0) { '{}' } else { $users | ConvertTo-Json -Depth 5 }
[IO.File]::WriteAllText($usersFile, $json, (New-Object Text.UTF8Encoding($false)))
$sha = [System.Security.Cryptography.SHA256]::Create()
$hex = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($id)) | ForEach-Object { $_.ToString('x2') })
$removed = 0
foreach ($f in @("saves\${hex}__world.json", "saves\${hex}__app.json", "world\standing\$hex.json")) {
  $p = Join-Path $data $f
  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force; $removed++ }
}
# sessions for that account
$tokFile = Join-Path $data 'tokens.json'
if (Test-Path $tokFile) {
  $tok = Get-Content $tokFile -Raw | ConvertFrom-Json
  foreach ($p in @($tok.PSObject.Properties)) { if ($p.Value.userId -eq $id) { $tok.PSObject.Properties.Remove($p.Name) } }
  $tj = if (($tok.PSObject.Properties | Measure-Object).Count -eq 0) { '{}' } else { $tok | ConvertTo-Json -Depth 5 -Compress }
  [IO.File]::WriteAllText($tokFile, $tj, (New-Object Text.UTF8Encoding($false)))
}
Start-ScheduledTask -TaskName $task
foreach ($i in 1..30) { try { $h = Invoke-RestMethod -UseBasicParsing -TimeoutSec 3 "http://127.0.0.1:$port/api/sync/health"; if ($h) { break } } catch { Start-Sleep -Seconds 1 } }
"DELETED=staging account '$id' and $removed save file(s); staging answering with $($h.users) account(s)"
"RESULT=PASS"
