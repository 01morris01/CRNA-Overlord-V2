# Create accounts on the STAGING instance from the box, for when registration is
# closed (the public Funnel case). Staging only: the paths are fixed below.
#
#   -Names alice,bob            exact usernames, or
#   -Count 12 -Prefix student   student-01 .. student-12
#
# A password is generated for each account. They are written ONCE to a file
# under C:\hub (Administrators and SYSTEM only) and are not printed here; hand
# them out and delete the file. The server holds accounts in memory, so the
# staging task is stopped while the accounts are added and started again.
param([string[]]$Names = @(), [int]$Count = 0, [string]$Prefix = 'student')
$ErrorActionPreference = 'Stop'
$data = 'C:\overlord-staging-data'; $checkout = 'C:\overlord-staging'; $task = 'OverlordStaging'; $port = 8810
$node = 'C:\Program Files\nodejs\node.exe'
# powershell -File hands 'a,b' over as ONE string; split it so -Names a,b means two accounts.
$Names = @($Names | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
if ($Count -gt 0) { $Names += 1..$Count | ForEach-Object { '{0}-{1:d2}' -f $Prefix, $_ } }
if (-not $Names.Count) { 'usage: -Names a,b  or  -Count 12 -Prefix student'; exit 1 }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$outFile = "C:\hub\staging-accounts-$stamp.txt"
$js = "C:\hub\staging-create-accounts-$stamp.mjs"
$lines = @(
  'import { pathToFileURL } from ''node:url'';',
  'import { randomBytes } from ''node:crypto'';',
  'import { appendFileSync } from ''node:fs'';',
  "const { openStore } = await import(pathToFileURL('C:/overlord-staging/server/store.mjs').href);",
  "const store = openStore('C:/overlord-staging-data');",
  'const [out, ...names] = process.argv.slice(2);',
  'for (const n of names) { const pw = randomBytes(6).toString(''base64url''); const r = await store.register(n, pw);',
  '  if (r.ok) { appendFileSync(out, n + ''  '' + pw + ''\r\n''); console.log(''CREATED='' + n); } else console.log(''SKIPPED='' + n + '' ('' + r.error + '')''); }'
)
Set-Content -Path $js -Value $lines -Encoding Ascii
Stop-ScheduledTask -TaskName $task
foreach ($i in 1..15) { if (-not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) { break }; Start-Sleep -Seconds 1 }
New-Item -ItemType File -Force -Path $outFile | Out-Null
icacls $outFile /inheritance:r /grant 'SYSTEM:F' /grant 'Administrators:F' | Out-Null
$ErrorActionPreference = 'Continue'
& $node $js $outFile @Names 2>&1 | ForEach-Object { "$_" }
$ErrorActionPreference = 'Stop'
Remove-Item $js -Force
Start-ScheduledTask -TaskName $task
foreach ($i in 1..30) { try { $h = Invoke-RestMethod -UseBasicParsing -TimeoutSec 3 "http://127.0.0.1:$port/api/sync/health"; if ($h) { break } } catch { Start-Sleep -Seconds 1 } }
"PASSWORDS_FILE=$outFile (usernames and passwords; readable by Administrators only; delete it after handing them out)"
"STAGING=answering with $($h.users) account(s)"
"RESULT=PASS"
