# OPTION A for reaching STAGING from outside the house: Tailscale Funnel.
#
# Students need no Tailscale. Funnel gives this node a PUBLIC HTTPS address,
#     https://3080-hub.tail9eadeb.ts.net/
# terminates TLS at Tailscale's edge and on this node with the node's own
# Let's Encrypt certificate, and forwards every request to http://127.0.0.1:8810
# (the staging instance). Nothing on the router changes; no port is forwarded.
#
# WHAT IT EXPOSES, TO THE WHOLE INTERNET, while it is on:
#   * everything the staging instance serves over HTTP: the game's files, and
#     the sign-in, account and save routes under /api/. Nothing else on this
#     box: not the live instance (8800/8801), not JARVIS, Ollama, Prowlarr or
#     Sunshine. Funnel only forwards the one target named below.
#   * the content set staging is serving. With "checkout" that is the WHOLE
#     repository minus the server's deny list, which includes material that is
#     not cleared for distribution (roadmap R7). This script therefore refuses
#     to enable Funnel unless staging reports content set "pilot-export"
#     (override: -AllowWholeCheckout, for a short supervised test only).
#   * the sign-in form. With registration "open" anyone on the internet can
#     create accounts, so this script refuses unless staging reports
#     registration "closed". Deploy with:
#        61-overlord-staging.ps1 -ContentSet export -Registration closed -TrustProxy
#     and create the students' accounts with 67-staging-create-accounts.ps1.
#   * the box's public name appears in certificate-transparency logs (it
#     already does: the certificate was issued on 2026-11-17).
#
# NOT DONE FOR YOU, on purpose. Run with no switch to see the state and the
# commands; nothing changes. Turning it on is one command the owner runs:
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File C:\3080-hub\win\65-overlord-offlan-funnel.ps1 -Enable -IUnderstandThisIsPublic
#
# First-time prerequisite (checked 2026-11-23: NOT yet granted on this tailnet):
# the tailnet policy must give this node the "funnel" attribute. The first
# -Enable prints a login.tailscale.com link that turns it on; that needs the
# owner's Tailscale sign-in in a browser. Run -Enable again afterwards.
#
# ROLLBACK (one command, immediate):
#   powershell -NoProfile -ExecutionPolicy Bypass -File C:\3080-hub\win\65-overlord-offlan-funnel.ps1 -Disable
# which runs "tailscale funnel --https=443 off" and confirms that no serve or
# funnel configuration is left. To also withdraw the capability, remove the
# "funnel" nodeAttrs entry in the admin console (Access controls).
param(
  [switch]$Enable,
  [switch]$IUnderstandThisIsPublic,
  [switch]$AllowWholeCheckout,
  [switch]$AllowDemoExam,
  [switch]$Disable
)
$ErrorActionPreference = 'Continue'
$target = 'http://127.0.0.1:8810'
$st = tailscale status --json | ConvertFrom-Json
$name = $st.Self.DNSName.TrimEnd('.')
$hasFunnel = [bool]($st.Self.CapMap.PSObject.Properties.Name | Where-Object { $_ -match 'funnel' })
$health = $null
try { $health = Invoke-RestMethod -UseBasicParsing -TimeoutSec 5 "$target/api/sync/health" } catch { }

if ($Disable) {
  tailscale funnel --https=443 off 2>&1 | Out-String | Write-Output
  $after = (tailscale funnel status 2>&1 | Out-String).Trim()
  "FUNNEL_STATUS=$after"
  if ($after -match 'No serve config') { "RESULT=PASS (nothing is published)" } else { "RESULT=CHECK: something is still configured; 'tailscale funnel reset' clears everything"; exit 1 }
  exit 0
}

"NODE=$name  online=$($st.Self.Online)"
"FUNNEL_CAPABILITY=" + $(if ($hasFunnel) { 'granted by the tailnet policy' } else { 'NOT granted: the first -Enable prints the link that turns it on (owner sign-in needed)' })
"FUNNEL_NOW=$((tailscale funnel status 2>&1 | Out-String).Trim())"
if ($health) { "STAGING=commit $($health.commit) on $($health.branch); content set $($health.content.set); registration $($health.registration); $($health.users) account(s)" }
else { "STAGING=not answering on $target" }
$lf = Get-Content 'C:\hub\overlord-staging-launch.mjs' -Raw -ErrorAction SilentlyContinue
"READY=" + (@(
  $(if ($health -and $health.content.set -eq 'pilot-export') { 'content set pilot-export: yes' } else { 'content set pilot-export: NO' }),
  $(if ($health -and $health.registration -eq 'closed') { 'registration closed: yes' } else { 'registration closed: NO' }),
  $(if ($lf -match '"OVERLORD_TRUST_PROXY":"1"') { 'deployed with -TrustProxy: yes' } else { 'deployed with -TrustProxy: NO (redeploy with it before enabling)' }),
  $(if ($health -and $health.demoExam) { 'demonstration exam off: NO (redeploy with -DemoExam off)' } else { 'demonstration exam off: yes' }),
  $(if ($hasFunnel) { 'funnel attribute: granted' } else { 'funnel attribute: NOT granted (owner approves it in the Tailscale admin console)' })
) -join '; ')
"PUBLIC_URL_WHEN_ON=https://$name/   (device test: https://$name/world/device-test.html)"
"ENABLE=powershell -NoProfile -ExecutionPolicy Bypass -File C:\3080-hub\win\65-overlord-offlan-funnel.ps1 -Enable -IUnderstandThisIsPublic"
"DISABLE=powershell -NoProfile -ExecutionPolicy Bypass -File C:\3080-hub\win\65-overlord-offlan-funnel.ps1 -Disable"

if (-not $Enable) { "RESULT=NOTHING CHANGED (status only)"; exit 0 }

if (-not $IUnderstandThisIsPublic) { "REFUSED=-Enable needs -IUnderstandThisIsPublic: this puts staging on the public internet."; exit 1 }
if (-not $health) { "REFUSED=staging is not answering; there is nothing to publish."; exit 1 }
if ($health.instance -ne 'staging') { "REFUSED=the server on 8810 does not say it is staging."; exit 1 }
if ($health.registration -ne 'closed') { "REFUSED=registration is open: anyone on the internet could create accounts. Redeploy staging with -Registration closed -TrustProxy first."; exit 1 }
$launch = Get-Content 'C:\hub\overlord-staging-launch.mjs' -Raw -ErrorAction SilentlyContinue
if ($launch -notmatch '"OVERLORD_TRUST_PROXY":"1"') { "REFUSED=staging was deployed without -TrustProxy. Behind Funnel every request arrives from this machine itself, so the per-address sign-in limits would treat the whole internet as one client. Redeploy with -ContentSet export -Registration closed -TrustProxy first."; exit 1 }
if ($health.demoExam -and -not $AllowDemoExam) { "REFUSED=staging is offering the demonstration exam form (questions not yet faculty-reviewed). External access needs it off: redeploy with -DemoExam off, or pass -AllowDemoExam if the owner has decided otherwise."; exit 1 }
if ($health.content.set -ne 'pilot-export' -and -not $AllowWholeCheckout) { "REFUSED=staging is serving the whole checkout, not the pilot export. Redeploy with -ContentSet export, or pass -AllowWholeCheckout for a short supervised test."; exit 1 }
tailscale funnel --bg --https=443 $target 2>&1 | Out-String | Write-Output
$now = (tailscale funnel status 2>&1 | Out-String).Trim()
"FUNNEL_STATUS=$now"
if ($now -match 'Funnel on') { "RESULT=PASS: staging is PUBLIC at https://$name/ until -Disable is run" } else { "RESULT=NOT ON: read the lines above (a login.tailscale.com link means the funnel attribute has to be approved first)"; exit 1 }
