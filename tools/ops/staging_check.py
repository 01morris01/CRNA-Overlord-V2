"""staging_check.py: a student account on STAGING, reached by the box's tailnet NAME over HTTPS, on two devices.

    uv run --with playwright==1.65.2 python3 tools/ops/staging_check.py OUT_DIR ACCOUNT.json [--base https://3080-hub.tail9eadeb.ts.net:8811] [--resolve 192.168.1.78]

  device A  a desktop-sized browser: signs in (creates the account the first time) through the page's own sign-in card,
            chooses a character if asked, walks in, walks a few steps
  server    the save's revision is read back with the account's own token
  device B  a tablet-sized touch browser with empty storage: signs in with the same account. It must arrive in the building
            as the same character without being asked to choose one, and its visit count must continue from device A's
  back      device A (closed while B was in use) opens again: it must pick up what device B wrote

--resolve IP: this Mac is not on the tailnet, so the tailnet NAME is pointed at the box's LAN address for this browser only.
The certificate is still checked against the name (HTTPS errors are NOT ignored), so this proves the name, the certificate,
sign-in and save sync; it does not prove the WireGuard path itself. The output says which was used.
Emulated devices: Chromium on this Mac with two viewports. Not an iPad."""
import sys, os, json, time, urllib.request, ssl, socket
from playwright.sync_api import sync_playwright

args = sys.argv[1:]
def opt(name, default=None): return args[args.index(name) + 1] if name in args else default
OUT, ACC = args[0], json.load(open(args[1])); BASE = opt("--base", "https://3080-hub.tail9eadeb.ts.net:8811").rstrip("/"); RESOLVE = opt("--resolve")
os.makedirs(OUT, exist_ok=True); host = BASE.split("//")[1].split(":")[0]
CHROME = ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] + ([f"--host-resolver-rules=MAP {host} {RESOLVE}"] if RESOLVE else [])
WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
results = []
def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)}); print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)

def sign_in(pg, create):
    pg.goto(f"{BASE}/world/index.html"); pg.wait_for_selector("#gUser", timeout=60000)
    try: pg.wait_for_function("!/Checking/.test(document.getElementById('gateFine').textContent)", timeout=10000)
    except Exception: pass
    fine = pg.inner_text("#gateFine")
    pg.fill("#gUser", ACC["username"]); pg.fill("#gPass", ACC["password"])
    pg.click("#gateForm button[type=submit]"); pg.wait_for_timeout(2500)
    if pg.evaluate("document.body.dataset.screen") == "gate" and create:
        pg.click("#gReg"); pg.wait_for_timeout(2500)
    pg.wait_for_function("document.body.dataset.screen !== 'gate'", timeout=30000)
    return fine

SECURE = BASE.startswith("https")
LOADS = "the page loads over HTTPS with a certificate the browser accepts for the name (no errors ignored)" if SECURE else "the page loads over plain HTTP (no certificate involved; the password crosses the network unencrypted)"
print(f"=== staging, two devices: {BASE}" + (f"  (name pointed at {RESOLVE} for this browser: LAN path, tailnet name and certificate)" if RESOLVE else "  (resolved normally)") + " ===")
with sync_playwright() as p:
    br = p.chromium.launch(headless=True, args=CHROME)
    A = br.new_context(viewport={"width": 1440, "height": 900}); a = A.new_page()
    try:
        fine = sign_in(a, True); certok = True
    except Exception as e:
        certok = False; check(LOADS, False, str(e)[:200]); br.close(); sys.exit(1)
    check(LOADS, certok)
    check("the sign-in card says progress is kept on the server", "follow you to another device" in fine, fine[:90])
    asked = a.evaluate("document.body.dataset.screen") == "character"
    if asked: a.wait_for_timeout(1500); a.click("#charGo")
    t0 = time.time(); a.wait_for_function(WORLD, timeout=240000)
    check("device A: signed in and walking in the building", True, f"{'character chosen, ' if asked else ''}{time.time() - t0:.0f} s to load")
    h = a.evaluate("fetch('/api/sync/health').then(r => r.json())")
    check("device A: the build is the staging instance (or predates the field and says nothing)", h.get("instance") in ("staging", None), f"{(h.get('commit') or '')[:7]} on {h.get('branch')}, content {((h.get('content') or {}).get('set'))}")
    a.mouse.click(720, 300); a.keyboard.down("KeyW"); a.wait_for_timeout(2500); a.keyboard.up("KeyW"); a.wait_for_timeout(4000)
    sa = a.evaluate("({ sess: JSON.parse(localStorage.getItem('hemodynamic_overlord_session')), ch: __ov.state.character, visits: __ov.state.visits })")
    tok = sa["sess"].get("token")
    rev_a = a.evaluate("(t) => fetch('/api/sync/save?slot=world', { headers: { authorization: 'Bearer ' + t } }).then(r => r.json())", tok)
    check("server: device A's save is stored under the account", rev_a.get("rev", 0) >= 1 and (rev_a.get("data") or {}).get("character", {}).get("person") == sa["ch"]["person"], f"revision {rev_a.get('rev')}, character {sa['ch']['person']}/{sa['ch']['colour']}, visits {sa['visits']}")
    a.screenshot(path=f"{OUT}/staging-device-A.png")
    # Device A's tab is closed before device B signs in. With both tabs open at once, the tab that saves second
    # overwrites the other's change: that is defect D1 in docs/pilot/JOURNEY.md, exercised by tools/pilot_journey_check.py,
    # and is not what this check is about.
    a.close(); a = None

    B = br.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=2, is_mobile=True, has_touch=True); b = B.new_page()
    sign_in(b, False); screen = b.evaluate("document.body.dataset.screen")
    check("device B (empty storage): not asked to choose a character again", screen != "character", f"screen after sign-in: {screen}")
    if screen == "character": b.click("#charGo")
    b.wait_for_function(WORLD, timeout=240000); b.wait_for_timeout(4000)
    sb = b.evaluate("({ ch: __ov.state.character, visits: __ov.state.visits })")
    check("device B: the same character, and the visit count continues from device A", sb["ch"] == sa["ch"] and sb["visits"] == sa["visits"] + 1, f"A {sa['ch']['person']} visits {sa['visits']} -> B {sb['ch']['person']} visits {sb['visits']}")
    rev_b = b.evaluate("(t) => fetch('/api/sync/save?slot=world', { headers: { authorization: 'Bearer ' + t } }).then(r => r.json())", tok)
    check("server: device B's visit reached the server", rev_b.get("rev", 0) > rev_a.get("rev", 0), f"revision {rev_a.get('rev')} -> {rev_b.get('rev')}")
    b.screenshot(path=f"{OUT}/staging-device-B.png")

    b.wait_for_timeout(2500); b.close()
    a = A.new_page(); a.goto(f"{BASE}/world/index.html"); a.wait_for_function(WORLD, timeout=240000); a.wait_for_timeout(2500)
    sa2 = a.evaluate("({ ch: __ov.state.character, visits: __ov.state.visits })")
    check("device A opened again (its storage kept): it has what device B wrote", sa2["visits"] == sb["visits"] + 1 and sa2["ch"] == sa["ch"], f"visits {sa2['visits']} (B had {sb['visits']})")
    br.close()
bad = [r for r in results if not r["ok"]]
json.dump({"base": BASE, "resolve": RESOLVE, "path": "LAN address with the tailnet name and certificate" if RESOLVE else "as resolved", "emulatedDevices": True, "account": ACC["username"], "results": results}, open(f"{OUT}/staging-check.json", "w"), indent=1)
print(f"\n{len(results) - len(bad)} of {len(results)} passed.")
sys.exit(1 if bad else 0)
