# OPTION B for reaching STAGING from outside the house: the tailnet only.
#
# Nothing is public. Each student installs the Tailscale app, signs in, and is
# either invited to this tailnet as a user or has this one machine SHARED with
# their own Tailscale account. They then open
#     https://3080-hub.tail9eadeb.ts.net:8811/world/index.html
# which already works on the tailnet: the firewall rules overlord-staging-8810
# and -8811 allow 100.64.0.0/10, and the server answers that name with the
# node's trusted certificate.
#
# NOTHING NEEDS ENABLING ON THIS BOX. This script changes nothing; it prints the
# state, tests the tailnet path locally, and prints what the owner does in the
# Tailscale admin console (it needs the owner's sign-in, so it is not scripted):
#
#   1. Access controls: REPLACE the default allow-all rule first. Every service
#      on this box (JARVIS 8900/8443, Ollama 11434, Prowlarr 9696, Sunshine,
#      the LIVE Overlord 8800/8801, ssh 22) accepts connections from the whole
#      tailnet range, so an invited or shared user could reach all of them
#      unless the policy says otherwise. The policy below keeps the owner's own
#      devices unrestricted and limits everyone else to staging's HTTPS port:
#
#        "grants": [
#          { "src": ["autogroup:owner", "autogroup:admin"], "dst": ["*"], "ip": ["*"] },
#          { "src": ["autogroup:member", "autogroup:shared"], "dst": ["3080-hub"], "ip": ["tcp:8811"] }
#        ]
#
#      (with "hosts": { "3080-hub": "100.109.174.126" } or a tag on the node).
#   2a. Invite: Users -> Invite external users, one email per student (Personal
#       plan: 3 users free; more needs a paid plan), role Member. OR
#   2b. Share: Machines -> 3080-hub -> Share, send each student the link. Shared
#       users are in their own tailnet and see only this one machine. No user
#       limit; this is the route that fits a class.
#   3. Each student: install Tailscale, accept the invite or share link, open
#      the URL above. MagicDNS must be on for the name to resolve (it is the
#      default); the certificate is for the name, not the 100.x address.
#
# WHAT IT EXPOSES: to the invited or shared accounts only, and only what the
# policy in step 1 allows. Without step 1 it exposes every service listed above
# to those accounts. Nothing is reachable from the public internet.
#
# ROLLBACK: remove the user (Users -> ... -> Remove) or the share (Machines ->
# 3080-hub -> Sharing -> Revoke); access ends at once. Restore the previous
# policy text in Access controls (the admin console keeps the history).
#
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File C:\3080-hub\win\66-overlord-offlan-tailnet.ps1
$ErrorActionPreference = 'Continue'
$st = tailscale status --json | ConvertFrom-Json
$name = $st.Self.DNSName.TrimEnd('.'); $ip = $st.Self.TailscaleIPs[0]
$peers = @(); if ($st.Peer) { $peers = @($st.Peer.PSObject.Properties | ForEach-Object { $_.Value }) }
"NODE=$name ($ip) online=$($st.Self.Online)"
"PEERS=$($peers.Count) other device(s) on or shared into this tailnet"
foreach ($p in $peers) { "  PEER=$($p.DNSName) os=$($p.OS) online=$($p.Online) sharee=$([bool]$p.ShareeNode)" }
$code = curl.exe -s -o NUL -w "%{http_code} verify=%{ssl_verify_result}" --max-time 8 --resolve "${name}:8811:$ip" "https://${name}:8811/api/sync/health"
"TAILNET_PATH=https://${name}:8811 answered $code on the tailnet address (asked from this box; verify=0 means the certificate is trusted for the name)"
foreach ($r in Get-NetFirewallRule -Name 'overlord-staging-*' -ErrorAction SilentlyContinue) {
  $af = $r | Get-NetFirewallAddressFilter; $pf = $r | Get-NetFirewallPortFilter
  "FIREWALL=$($r.Name) port $($pf.LocalPort) from $($af.RemoteAddress -join ',')"
}
"STUDENT_URL=https://${name}:8811/world/index.html"
"DEVICE_TEST_URL=https://${name}:8811/world/device-test.html"
"RESULT=NOTHING CHANGED (status only; the invitations and the access policy are the owner's steps in the admin console)"
