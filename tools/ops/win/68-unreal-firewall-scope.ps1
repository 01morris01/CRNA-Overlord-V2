# Narrow the Windows firewall rules that Unreal Engine and the Epic launcher created for themselves.
#
# Found 2026-11-23: ten inbound rules ("TCP/UDP Query User{...}", made when Windows asked "allow this app?" at first
# run) for UnrealEditor, UnrealTraceServer, zenserver, EpicWebHelper and EpicGamesLauncher, each allowing ANY port from
# ANY address on the Private and Public profiles. While Unreal runs, its listening ports (trace 1981/1989, editor
# session ports, zen 8558) answer from every machine that can reach this box.
#
# What these programs need inbound (Epic's documentation):
#   zenserver            the local derived-data store. Other machines connect only for a SHARED cache, which is not set up here.  -> this machine only
#   EpicWebHelper        the embedded browser of the launcher and editor. Makes outbound requests only.                           -> this machine only
#   EpicGamesLauncher    downloads and sign-in are outbound. Inbound is not needed.                                               -> this machine only
#   UnrealTraceServer    records traces. Another device connects only for remote Unreal Insights sessions.                         -> this machine only (or LAN with -Lan)
#   UnrealEditor         Multi-User Editing, UDP Messaging / Live Link and remote control use the LAN when used; the headless
#                        pipeline here (commandlets, -nullrhi, MetaHuman builds) talks to nothing but this machine.                -> this machine only (or LAN with -Lan)
# Loopback traffic is never filtered by these rules, so everything on this machine keeps working whatever the scope is.
# Outbound is not touched: sign-in, downloads and the marketplace are unaffected.
#
#   (no switch)   list the rules and what would change; change nothing
#   -Apply        export the whole firewall policy to C:\hub\firewall-backup-<stamp>.wfw, then set the scope of those rules
#   -Lan          with -Apply: UnrealEditor and UnrealTraceServer are allowed from the local subnet instead of this machine only
#   -Revert       put those rules back to "any address" (what Windows made). To restore the WHOLE policy from the export instead:
#                 netsh advfirewall import C:\hub\firewall-backup-<stamp>.wfw
# The rules are kept (not deleted) so that Windows does not ask the question again and make new wide ones.
param([switch]$Apply, [switch]$Lan, [switch]$Revert)
$ErrorActionPreference = 'Stop'
# Windows refuses loopback addresses as a rule scope (and loopback is never filtered anyway), so "this machine only" is
# written as the box's own LAN address: no other machine can have it.
$local = @((Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like '192.168.*' } | Select-Object -First 1).IPAddress)
if (-not $local[0]) { throw 'could not read the LAN address of this machine' }
$plan = [ordered]@{ 'zenserver' = $local; 'epicwebhelper' = $local; 'epicgameslauncher' = $local; 'unrealtraceserver' = $(if ($Lan) { 'LocalSubnet' } else { $local }); 'unrealeditor' = $(if ($Lan) { 'LocalSubnet' } else { $local }) }
$rules = Get-NetFirewallRule -Direction Inbound | Where-Object { $_.Action -eq 'Allow' } | ForEach-Object {
  $prog = ($_ | Get-NetFirewallApplicationFilter).Program
  $key = $plan.Keys | Where-Object { $prog -and ([IO.Path]::GetFileNameWithoutExtension($prog).ToLower() -like "$_*") } | Select-Object -First 1
  if ($key) { [pscustomobject]@{ Rule = $_; Key = $key; Program = $prog } }
}
if (-not $rules) { 'NO_RULES=no Unreal or Epic inbound allow rules found'; exit 0 }
if ($Apply -or $Revert) {
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $backup = "C:\hub\firewall-backup-$stamp.wfw"
  netsh advfirewall export $backup | Out-Null
  if (-not (Test-Path $backup)) { throw 'the firewall export was not written; nothing was changed' }
  "BACKUP=$backup ($((Get-Item $backup).Length) bytes; restore everything with: netsh advfirewall import $backup)"
}
foreach ($r in $rules) {
  $af = $r.Rule | Get-NetFirewallAddressFilter; $pf = $r.Rule | Get-NetFirewallPortFilter
  $now = ($af.RemoteAddress -join ','); $want = if ($Revert) { 'Any' } else { ($plan[$r.Key] -join ',') }
  # Windows made these rules with edge traversal 'Defer to user', which it refuses to combine with an address scope. Narrowing
  # therefore also sets edge traversal to Block (no unsolicited traffic from the internet through NAT traversal); -Revert
  # puts both back as Windows made them.
  if ($Apply) { Set-NetFirewallRule -Name $r.Rule.Name -EdgeTraversalPolicy Block -RemoteAddress $plan[$r.Key] }
  if ($Revert) { Set-NetFirewallRule -Name $r.Rule.Name -RemoteAddress Any -EdgeTraversalPolicy DeferToUser }
  $after = (($r.Rule | Get-NetFirewallAddressFilter).RemoteAddress -join ',')
  $edge = (Get-NetFirewallRule -Name $r.Rule.Name).EdgeTraversalPolicy
  "{0,-18} {1} ports={2} profiles={3} enabled={4} edge={7} | remote: {5}{6}" -f (Split-Path $r.Program -Leaf), $pf.Protocol, $pf.LocalPort, $r.Rule.Profile, $r.Rule.Enabled, $now, $(if ($Apply -or $Revert) { " -> $after" } else { "  (would become $want)" }), $edge
}
if ($Apply -or $Revert) { "RESULT=PASS ($(@($rules).Count) rules set)" } else { 'RESULT=NOTHING CHANGED (list only; -Apply to narrow)' }
