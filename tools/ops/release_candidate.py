#!/usr/bin/env python3
"""release_candidate.py: tag a candidate, put it on STAGING, run every check against it, write a dated report.

    python3 tools/ops/release_candidate.py [--ref pilot/integration] [--no-tag] [--only "part;part"] [--skip "part;part"]
                                           [--content-set auto|checkout|export] [--out DIR] [--no-deploy]

What it does, in order:
  1. tags the tip of --ref (default pilot/integration) as pilot-rc/<yyyymmdd-hhmm> in the main repository (a local tag;
     nothing is pushed anywhere)
  2. refreshes the box's mirror with every branch and tag, and deploys the tag to STAGING with the guarded deploy
     (win/61-overlord-staging.ps1 -ContentSet auto). If staging is serving something the candidate does not descend from
     (another branch was being tried there), -AllowRollback is passed and the report says so. The LIVE instance is never
     touched; its health is read before and after and must be identical.
  3. checks out the same commit in a scratch worktree and runs the local checks there (engine suite, case layer, credits,
     server tests), so they test the candidate's own files
  4. opens an ssh tunnel 127.0.0.1:8251 -> staging's 8810 and runs every browser check in docs/pilot/CHECKS.md, and
     tools/pilot_journey_check.py, against it. The checks take a port on 127.0.0.1; through the tunnel that port IS the
     staging server on the box, so every file and every API call in these runs is served by the deployed candidate
  5. runs the ops checks against staging directly: isolation, two-device save over the tailnet name, the device-test page
     (emulated), the port scan, and the hub's verify.sh
  6. writes RC-REPORT.md: the candidate, each check with its own numbers, and the remaining blockers: failed checks, what
     staging itself reports (content set, registration), and every roadmap row that is not finished, with its owner

Nothing in the report is a judgement of readiness. It lists what ran, what it printed and what is open. Whether the
candidate goes to students is the owner's decision."""
import datetime, json, os, re, shutil, signal, subprocess, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); OPS_WT = os.path.abspath(os.path.join(HERE, "..", ".."))
def sh(cmd, cwd=None, timeout=None, env=None):
    p = subprocess.run(cmd, cwd=cwd, shell=isinstance(cmd, str), capture_output=True, text=True, timeout=timeout, env=env)
    return p.returncode, (p.stdout + p.stderr).replace("\r", "")
def opt(name, default=None): return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default
REPO = os.path.dirname(sh(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], cwd=OPS_WT)[1].strip())
REF = opt("--ref", "pilot/integration"); CONTENT = opt("--content-set", "export"); REGISTRATION = opt("--registration", "closed"); DEMO = opt("--demo-exam", "on")
ONLY = [x.strip().lower() for x in (opt("--only") or "").split(";") if x.strip()]; SKIP = [x.strip().lower() for x in (opt("--skip") or "").split(";") if x.strip()]     # parts of check names, separated by ;
BOX = os.environ.get("BOX_IP", "192.168.1.78"); KEY = os.path.expanduser("~/.ssh/id_ed25519"); TSNAME = "3080-hub.tail9eadeb.ts.net"
HUB = os.path.expanduser(os.environ.get("HUB", "~/Desktop/3080-hub")); PORT = "8251"
PW = "playwright==1.65.2"
stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M"); TAG = f"pilot-rc/{stamp}"
OUT = os.path.expanduser(opt("--out", f"~/Developer/crna-builds/overlord-pilot/ops/rc/{stamp}")); os.makedirs(OUT, exist_ok=True)
SSH = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-i", KEY, f"User 11@{BOX}"]
def box_ps(script, *a): return sh(SSH + [f"powershell -NoProfile -ExecutionPolicy Bypass -File {script} {' '.join(a)}"], timeout=900)
def health(base):
    try:
        with urllib.request.urlopen(base + "/api/sync/health", timeout=10) as r: return json.loads(r.read().decode())
    except Exception as e: return {"error": str(e)}
def say(*a): print(*a, flush=True)

notes = []; rows = []
# ---------------------------------------------------------------- 1. the candidate
commit = sh(["git", "rev-parse", f"{REF}^{{commit}}"], cwd=REPO)[1].strip()
if not re.fullmatch(r"[0-9a-f]{40}", commit): sys.exit(f"cannot resolve {REF}")
if "--no-tag" in sys.argv:
    TAG = None; target = commit
else:
    code, out = sh(["git", "tag", "-a", TAG, commit, "-m", f"Pilot release candidate {stamp} from {REF}"], cwd=REPO)
    if code: sys.exit("could not tag: " + out)
    target = TAG
subject = sh(["git", "log", "-1", "--format=%s", commit], cwd=REPO)[1].strip()
say(f"=== release candidate {TAG or '(untagged)'}: {commit[:7]} on {REF}  \"{subject}\" ===")
say(f"    report folder: {OUT}")

# ---------------------------------------------------------------- 2. deploy to staging
live_before = health(f"http://{BOX}:8800"); stg_before = health(f"http://{BOX}:8810")
deploy_log = ""
if "--no-deploy" not in sys.argv:
    code, out = sh([os.path.join(HUB, "refresh-box-mirror.sh"), "--all"], timeout=1800); deploy_log += out
    if code: sys.exit("mirror refresh failed:\n" + out)
    say("    mirror: " + out.strip().splitlines()[-1])
    for f in sorted(os.listdir(os.path.join(HUB, "win"))):
        if re.match(r"6[1-9]-.*\.ps1$", f): sh(["scp", "-q", "-i", KEY, os.path.join(HUB, "win", f), f"User 11@{BOX}:C:/3080-hub/win/{f}"])
    args = ["-Branch", REF if sh(["git", "show-ref", "--verify", "-q", f"refs/heads/{REF}"], cwd=REPO)[0] == 0 else "pilot/integration", "-Commit", target, "-ContentSet", CONTENT, "-Registration", REGISTRATION, "-DemoExam", DEMO, "-GatedAssets", opt("--gated-assets", "off")]
    cur = stg_before.get("commit")
    if cur and cur != commit and sh(["git", "merge-base", "--is-ancestor", cur, commit], cwd=REPO)[0] != 0:
        args.append("-AllowRollback"); notes.append(f"Staging was serving {cur[:7]} ({stg_before.get('branch')}), which the candidate does not descend from, so the deploy was run with -AllowRollback. That commit is still in the mirror.")
    code, out = box_ps(r"C:\3080-hub\win\61-overlord-staging.ps1", *args); deploy_log += "\n" + out
    open(f"{OUT}/deploy.log", "w").write(deploy_log)
    if "RESULT=PASS" not in out: say(out); sys.exit("STAGING DEPLOY FAILED; no checks were run")
    for line in out.splitlines():
        if line.startswith(("MOVE=", "CONTENT_SET=", "WARN=", "RUNTIME_", "EXPORT=")): say("    " + line)
        if line.startswith("WARN="): notes.append("Deploy: " + line[5:])
stg = health(f"http://{BOX}:8810")
if stg.get("commit") != commit: sys.exit(f"staging serves {stg.get('commit')}, not the candidate {commit}")

# ---------------------------------------------------------------- 3. the candidate's own files, locally
WT = os.path.join(os.path.dirname(OPS_WT), "overlord-next-rc")
if not os.path.isdir(WT): sh(["git", "worktree", "add", "--detach", WT, commit], cwd=REPO)
else: sh(["git", "checkout", "--detach", "-f", commit], cwd=WT)
nm = os.path.join(WT, "crisis-sim", "node_modules")
if not os.path.exists(nm): os.symlink(os.path.join(REPO, "crisis-sim", "node_modules"), nm)
if sh(["git", "rev-parse", "HEAD"], cwd=WT)[1].strip() != commit: sys.exit("the scratch worktree is not at the candidate")
ACC = os.path.join(WT, "tools", "test-account.example.json")

TIMING = ("sectioned figure labels", "frame rate", "engine suite")      # checks with a time budget: a failure is re-run once, and both results and the load average are reported
def run(name, cmd, cwd, timeout, kind, expect=None, env=None, _again=False):
    """Run one check; keep its whole output; pull its own count out of what it printed."""
    if (ONLY and not any(x in name.lower() for x in ONLY)) or any(x in name.lower() for x in SKIP):
        rows.append({"name": name, "kind": kind, "ran": False, "summary": "not run in this pass", "ok": None}); return
    say(f"--- {name} ..."); t0 = time.time(); log = f"{OUT}/{re.sub(r'[^a-z0-9]+', '-', name.lower())}.log"
    try: code, out = sh(cmd, cwd=cwd, timeout=timeout, env=env)
    except subprocess.TimeoutExpired as e: code, out = 124, ((e.stdout or b"").decode(errors="replace") if isinstance(e.stdout, bytes) else (e.stdout or "")) + f"\nTIMED OUT after {timeout} s"
    open(log, "w").write(out); secs = round(time.time() - t0)
    tail = [l for l in out.strip().splitlines() if l.strip()][-40:]
    counts = re.findall(r"(\d+) (?:of|/) (\d+)(?: steps| passed| checks)?", "\n".join(tail)) or re.findall(r"Tests\s+(?:(\d+) failed \| )?(\d+) passed", out) or re.findall(r"ℹ pass (\d+)", out)
    fails = len(re.findall(r"^\s*(?:FAIL|✖|×)\b", out, re.M))
    summary = (tail[-1] if tail else "(no output)")[:200]
    m = re.search(r"Tests\s+(.*)", out)
    if m: summary = "vitest: " + m.group(1).strip()[:120]
    m2 = re.findall(r"ℹ (pass|fail) (\d+)", out)
    if m2 and "vitest" not in summary: summary = "node --test: " + ", ".join(f"{k} {v}" for k, v in m2)
    ok = (code == 0) if expect is None else expect(code, out)
    # Some checks exit 0 with failed lines (kit_check, clinical_check). Their own count decides, not the exit code.
    mc = re.search(r"(\d+) (?:of|/) (\d+)", summary)
    if expect is None and mc and int(mc.group(1)) < int(mc.group(2)): ok = False
    load = "load average %.1f" % os.getloadavg()[0]
    if not ok and not _again and any(t in name.lower() for t in TIMING):
        say(f"    FAIL exit {code}, {secs} s ({load}): {summary} -- timing-sensitive: running it once more, alone")
        os.rename(log, log[:-4] + "-first.log"); first = summary; run(name, cmd, cwd, timeout, kind, expect, env, _again=True)
        rows[-1]["summary"] = f"{rows[-1]['summary']} (first run, {load}: {first})"[:400]; return
    if any(t in name.lower() for t in TIMING): summary = f"{summary} [{load}]"
    rows.append({"name": name, "kind": kind, "ran": True, "exit": code, "seconds": secs, "summary": summary, "failLines": fails, "ok": ok, "log": os.path.basename(log)})
    say(f"    {'ok  ' if ok else 'FAIL'} exit {code}, {secs} s: {summary}")

run("Engine suite (vitest)", ["npx", "vitest", "run"], os.path.join(WT, "crisis-sim"), 1500, "local")      # not piped: the exit code must be vitest's
import glob
NAMES = {"cases_check.mjs": "Case layer", "credits_check.mjs": "Credits and licences", "exam_check.mjs": "Practice-exam bank"}
for f in sorted(glob.glob(os.path.join(WT, "tools", "*_check.mjs"))):          # every validator the candidate carries
    if os.path.basename(f) == "pilot_export_check.mjs":      # needs an export to check: build one from the candidate in a scratch folder
        import tempfile; ex = os.path.join(os.path.realpath(tempfile.mkdtemp(prefix="overlord-rc-export-")), "site")
        run("Pilot export: built from the candidate, no excluded file on disk or served", f"node tools/pilot_export.mjs '{ex}' --with-narration >/dev/null && node tools/pilot_export_check.mjs '{ex}' 8253", WT, 900, "local")
        shutil.rmtree(os.path.dirname(ex), ignore_errors=True); continue
    run(NAMES.get(os.path.basename(f), os.path.basename(f)), ["node", os.path.relpath(f, WT)], WT, 300, "local")
tests = sorted(os.path.relpath(f, WT) for pat in ("server/*.test.mjs", "tools/*.test.mjs", "tools/ops/*.test.mjs") for f in glob.glob(os.path.join(WT, pat)))
run(f"Node unit tests ({len(tests)} files: server, save shape, program, exam, wardrobe, ops)", ["node", "--test"] + tests, WT, 900, "local")
open(f"{OUT}/unit-test-files.txt", "w").write("\n".join(tests) + "\n")

# Where registration is closed nobody can create an account from a page, the checks included. A batch is issued on the box
# (67-staging-create-accounts.ps1), read once over ssh, and the passwords file there is deleted.
ISSUED = []
if health(f"http://{BOX}:8810").get("registration") == "closed":
    code, out = box_ps(r"C:\3080-hub\win\67-staging-create-accounts.ps1", "-Count", "58", "-Prefix", f"rc-{stamp}")
    code, txt = sh(SSH + ['powershell -NoProfile -Command "Get-ChildItem C:\\hub\\staging-accounts-*.txt | ForEach-Object { Get-Content $_.FullName; Remove-Item $_.FullName -Force }"'])
    # Only this batch: a passwords file left from an earlier run must not hand its (other) accounts to these checks.
    ISSUED = [{"username": l.split()[0], "password": l.split()[1], "issued": True} for l in txt.splitlines() if len(l.split()) == 2 and l.startswith(f"rc-{stamp}-")]
    say(f"    registration is closed: {len(ISSUED)} accounts issued on the box for the checks")
    if len(ISSUED) < 48: sys.exit("could not issue accounts for the checks")      # 58 since the pre-op, OR machine, OR monitors, airway, vitals, drug-drawer, ECG-lead and XR checks joined the browser checks
    # The issue script restarts staging. Wait until it answers, then sign each account in once through the API, so a check
    # that later reports "Wrong username or password" is about the page, not about the account.
    for _ in range(60):
        if health(f"http://{BOX}:8810").get("commit") == commit: break
        time.sleep(1)
    bad = []
    for a in ISSUED:
        try:
            r = urllib.request.urlopen(urllib.request.Request(f"http://{BOX}:8810/api/sync/login", data=json.dumps({"username": a["username"], "password": a["password"]}).encode(), headers={"content-type": "application/json"}, method="POST"), timeout=20)
            if not json.loads(r.read()).get("ok"): bad.append(a["username"])
        except Exception as e: bad.append(f"{a['username']} ({e})")
    say(f"    every issued account signs in through the API: {'yes' if not bad else 'NO: ' + ', '.join(bad)}")
    if bad: notes.append("Issued accounts that did not sign in through the API before the checks: " + ", ".join(bad))
def issued_file(name):
    a = ISSUED.pop(0); f = os.path.join(OUT, name); json.dump(a, open(f, "w")); os.chmod(f, 0o600); return f

# ---------------------------------------------------------------- 4. browser checks against staging, through a tunnel
tunnel = subprocess.Popen(SSH[:-1] + ["-N", "-o", "ExitOnForwardFailure=yes", "-L", f"127.0.0.1:{PORT}:127.0.0.1:8810", SSH[-1]])
try:
    for _ in range(30):
        time.sleep(0.5)
        if health(f"http://127.0.0.1:{PORT}").get("commit") == commit: break
    else: sys.exit("the tunnel to staging did not come up")
    say(f"    tunnel: 127.0.0.1:{PORT} is staging ({commit[:7]})")
    uv = lambda extra, script, *a: ["uv", "run", "--with", PW] + sum([["--with", e] for e in extra], []) + ["python3", script] + list(a)
    o = lambda n: os.path.join(OUT, n)
    # Each browser check gets its OWN account, registered on staging beforehand. The checks were written against the static
    # dev server, where an account lives in one browser; on a real server a shared account's save would follow one check
    # into the next, and a first sign-in for an account that does not exist yet logs a 401 that the checks count as an error.
    made = [0]
    def acc():
        made[0] += 1
        if ISSUED: a = dict(ISSUED.pop(0)); a["second"] = ISSUED.pop(0) if len(ISSUED) > 8 else None      # a check that needs a second student (first visit on a tablet, two_device J2) takes "second"
        else:
            a = {"username": f"rc-{stamp}-{made[0]:02d}", "password": f"rc-{int(time.time() * 1000) % 10**9}-{made[0]}"}
            req = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/sync/register", data=json.dumps(a).encode(), headers={"content-type": "application/json"}, method="POST")
            try: urllib.request.urlopen(req, timeout=20).read()
            except Exception as e: say(f"    could not pre-register {a['username']}: {e}")
        f = o(f"account-{made[0]:02d}.json"); json.dump(a, open(f, "w")); os.chmod(f, 0o600); return f
    ACCOUNT = '<account>'
    # On STAGING the build is the pilot export: the pilot content set, no classic app, no legacy cases. The checks here are
    # the ones written for (or indifferent to) that set. The checks that walk the classic content set run further down,
    # against a server started from the candidate's own checkout; the report says which is which.
    S3 = ["numpy", "scipy", "pillow"]      # every browser check gets these: tools/walk_common.py (imported through pilot_journey_check) needs numpy
    B = [("Offline load", uv(S3, "tools/offline_check.py", PORT), 300),
         ("First visit (a new student's first minutes)", uv(S3, "tools/first_visit_check.py", o("first-visit"), ACCOUNT, PORT), 1200),
         ("Every scheduled patient at a bay, every button", uv(S3, "tools/bays_check.py", o("bays"), ACCOUNT, PORT), 2400),
         ("Two devices (pre-op work, character, record)", uv(S3, "tools/two_device_check.py", o("two-device"), ACCOUNT, PORT), 1500),
         ("Hands", uv(S3, "tools/hands_check.py", o("hands"), ACCOUNT, PORT), 900),
         ("CT exhibit", uv(S3, "tools/scan_check.py", o("scan"), ACCOUNT, PORT), 600),
         ("Plexus navigation", uv(S3, "tools/plexus_nav_check.py", o("plexus-nav"), ACCOUNT, PORT), 600),
         ("Phone and tablet sizes (emulated)", uv(S3, "tools/small_screen_check.py", o("small-screen"), ACCOUNT, PORT), 600),
         ("Twin-stick controls", uv(S3, "tools/twin_stick_check.py", o("twin-stick"), ACCOUNT, PORT), 600),
         ("Credits on screen", uv(S3, "tools/credits_view_check.py", o("credits-view"), ACCOUNT, PORT), 600),
         ("Goal line does not block look-drag (emulated touch)", uv(S3, "tools/goal_touch_check.py", o("goal-touch"), PORT, ACCOUNT), 600),
         ("OR monitors: placing, reading, phone panels, draw cost (emulated phone)", uv(S3, "tools/or_monitors_check.py", o("or-monitors"), ACCOUNT, PORT), 1500),
         ("OR machine by touch, checkout, bag and mask, carts (EMULATED phone)", uv(S3, "tools/or_machine_check.py", o("or-machine"), ACCOUNT, PORT), 900),
         ("Airway by hand: mask, bag, laryngoscope, tube, stylet, cuff, circuit (EMULATED phone)", uv(S3, "tools/or_airway_check.py", o("or-airway"), ACCOUNT, PORT), 900),
         ("ECG leads by hand: five leads, any lead on any site, trace only with all five, a swapped pair recorded (EMULATED phone)", uv(S3, "tools/or_ecg_check.py", o("or-ecg"), ACCOUNT, PORT), 900),
         ("Vitals strip: visible, placement, channel values, font sizes, tap-to-monitor (EMULATED phone)", uv(S3, "tools/vitals_strip_check.py", o("vitals-strip"), ACCOUNT, PORT), 900),
         ("XR: the operating room in a WebXR session, ray take / place / press / hold / turn, places, panels, leaving; the device-test page (EMULATED headset, IWER: no XR device)", uv(S3, "tools/xr_check.py", o("xr"), ACCOUNT, PORT), 1200),
         ("Drug drawer: taps, screens and scrolls to give a drug, three phone sizes (EMULATED phone)", uv(S3, "tools/drug_flow_check.py", o("drug-flow"), ACCOUNT, PORT), 900),
         ("Pre-op assessment sheet, two patients (EMULATED phone)", uv(S3, "tools/preop_check.py", o("preop"), ACCOUNT, PORT), 900)]
    LOCAL = [("OR case (classic set)", uv(S3, "tools/periop_check.py", o("periop"), ACCOUNT, "8252"), 1200),
         ("Endoscopy case (classic set)", uv(S3, "tools/endo_check.py", o("endo"), ACCOUNT, "8252"), 900),
         ("Hand-held kit (classic set)", uv(S3, "tools/kit_check.py", o("kit"), ACCOUNT, "8252"), 600),
         ("Clinical rooms (classic set)", uv(S3, "tools/clinical_check.py", o("clinical"), ACCOUNT, "8252"), 600),
         ("Plexus + regional journey", uv(S3, "tools/journey_check.py", o("journey"), ACCOUNT, "8252"), 1200),
         ("New rooms on foot", uv(S3, "tools/rooms_check.py", o("rooms"), ACCOUNT, "8252"), 1500),
         ("Movement in the OR", uv(S3, "tools/movement_check.py", o("movement"), ACCOUNT, "8252"), 900)]
    # Checks with a time budget run LAST, alone, after every other check (section 7 below), each on its own fresh local server.
    TIMED = [("Sectioned figure labels", uv(S3, "tools/figure_labels_check.py", o("figure-labels"), ACCOUNT, "8252"), 900),
         ("Frame rate, visible window (no pass/fail)", uv(S3, "tools/perf_check.py", o("perf.json"), ACCOUNT, "8252"), 900)]
    for name, cmd, to in B:
        if os.path.exists(os.path.join(WT, cmd[cmd.index("python3") + 1])):
            skip = (ONLY and not any(x in name.lower() for x in ONLY)) or any(x in name.lower() for x in SKIP)
            run(name, [(acc() if c == ACCOUNT and not skip else c) for c in cmd], WT, to, "staging via tunnel")
        else: rows.append({"name": name, "kind": "staging via tunnel", "ran": False, "summary": "the check script is not in this commit", "ok": None})
    jacc = o("journey-account.json")
    if ISSUED: issued_file("journey-account.json")
    else: json.dump({"username": f"rc-{stamp}", "password": f"rc-pass-{int(time.time()) % 1000000}"}, open(jacc, "w"))
    if os.path.exists(os.path.join(WT, "tools", "crisis_check.py")): run("Malignant hyperthermia drill", uv(S3, "tools/crisis_check.py", o("crisis"), acc(), PORT), WT, 1500, "staging via tunnel")
    if os.path.exists(os.path.join(WT, "tools", "neuraxial_check.py")): run("Spinal and epidural cases", uv(["numpy", "scipy", "pillow"], "tools/neuraxial_check.py", o("neuraxial"), acc(), PORT), WT, 1500, "staging via tunnel")
    # Gated asset folders: checked when the staging server says the gate is on; otherwise recorded as off (an owner decision).
    if os.path.exists(os.path.join(WT, "tools", "ops", "gated_check.mjs")):
        if health(f"http://{BOX}:8810").get("gatedAssets"): run("Gated asset folders (signed out 401, signed in 200)", ["node", "tools/ops/gated_check.mjs", f"http://127.0.0.1:{PORT}", acc()], WT, 300, "staging via tunnel")
        else: rows.append({"name": "Gated asset folders", "kind": "staging via tunnel", "ran": False, "summary": "gate is off on this staging build (OVERLORD_GATED_ASSETS not set); asset files are served to the LAN without sign-in", "ok": None})
    run("Student path, two devices, conflict", uv(["numpy", "scipy"], "tools/pilot_journey_check.py", o("pilot-journey"), jacc, PORT), WT, 2400, "staging via tunnel")
finally:
    tunnel.send_signal(signal.SIGTERM)
    try: tunnel.wait(timeout=10)
    except Exception: tunnel.kill()

# The progression check needs demonstration exam forms switched on (data/world/pilot.local.json), which staging does not
# have and should not have. It runs against a server started here from the candidate's own files, with a scratch data folder.
if "--staging-only" not in sys.argv:
    import tempfile
    scratch0 = tempfile.mkdtemp(prefix="overlord-rc-classic-")
    srv0 = subprocess.Popen(["node", "server/overlord-server.mjs"], cwd=WT, env={**os.environ, "OVERLORD_PORT": "8252", "OVERLORD_HTTPS_PORT": "0", "OVERLORD_DATA": scratch0, "OVERLORD_TLS_CERT": "", "OVERLORD_TLS_KEY": "", "OVERLORD_ROOT": WT, "OVERLORD_STATIC_DENY": "off"}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    # OVERLORD_STATIC_DENY=off on this LOCAL 127.0.0.1 server only: the classic set shows its draft answer keys from files
    # (mock-or-day/answer-keys), which the server's deny list refuses everywhere since the pilot keys moved behind /api/pilot/key.
    # The classic set is not in the pilot export; staging keeps the deny list on (the exposure check proves it).
    try:
        time.sleep(2); n0 = [0]
        def local_acc():
            n0[0] += 1; a = {"username": f"rc-local-{n0[0]:02d}", "password": f"rc-local-pass-{n0[0]}"}
            try: urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8252/api/sync/register", data=json.dumps(a).encode(), headers={"content-type": "application/json"}, method="POST"), timeout=20).read()
            except Exception as e: say(f"    could not register {a['username']} on the local server: {e}")
            f = os.path.join(OUT, f"local-account-{n0[0]:02d}.json"); json.dump(a, open(f, "w")); return f
        for name, cmd, to in LOCAL:
            if os.path.exists(os.path.join(WT, cmd[cmd.index("python3") + 1])):
                skip = (ONLY and not any(x in name.lower() for x in ONLY)) or any(x in name.lower() for x in SKIP)
                run(name, [(local_acc() if c == ACCOUNT and not skip else c) for c in cmd], WT, to, "local server, candidate checkout (classic content set)")
    finally:
        srv0.terminate()
        try: srv0.wait(timeout=10)
        except Exception: srv0.kill()
        shutil.rmtree(scratch0, ignore_errors=True)

prog = os.path.join(WT, "tools", "progression_check.py")
if os.path.exists(prog) and "--staging-only" not in sys.argv:
    import tempfile
    local_cfg = os.path.join(WT, "data", "world", "pilot.local.json"); made = not os.path.exists(local_cfg)
    if made: open(local_cfg, "w").write('{ "allowDemoExam": true }\n')
    scratch = tempfile.mkdtemp(prefix="overlord-rc-data-")
    srv = subprocess.Popen(["node", "server/overlord-server.mjs"], cwd=WT, env={**os.environ, "OVERLORD_PORT": "8252", "OVERLORD_HTTPS_PORT": "0", "OVERLORD_DATA": scratch, "OVERLORD_TLS_CERT": "", "OVERLORD_TLS_KEY": ""}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(2)
        run("School progression, four students (demonstration exam forms; local server from the candidate's files)", ["uv", "run", "--with", PW, "python3", "tools/progression_check.py", o("progression"), "8252"], WT, 3000, "local sync server")
    finally:
        srv.terminate()
        try: srv.wait(timeout=10)
        except Exception: srv.kill()
        shutil.rmtree(scratch, ignore_errors=True)
        if made: os.remove(local_cfg)

# ---------------------------------------------------------------- 5. ops checks against staging itself
iso = ["--account-a", issued_file("iso-a.json"), "--account-b", issued_file("iso-b.json")] if ISSUED else []
run("Access isolation (two accounts, signed-out surface, lockout)", ["node", "tools/ops/isolation_check.mjs", f"https://{TSNAME}:8811", "--resolve", BOX, "--json", o("isolation.json"), "--any"] + iso, OPS_WT, 300, "staging direct")
exp_acc = issued_file("exposure-account.json") if ISSUED else None
if exp_acc:
    run("Exposure: every excluded path class, signed out and as a student", ["node", "tools/ops/exposure_check.mjs", f"http://{BOX}:8810", "--account", exp_acc, "--json", o("exposure.json")], OPS_WT, 1500, "staging direct")
    if os.path.exists(os.path.join(OPS_WT, "tools", "ops", "exam_sitting_check.py")) and health(f"http://{BOX}:8810").get("demoExam"):
        run("Practice exam: one whole sitting through the page and one through the API (fixture: eligible save written through the save route)", ["uv", "run", "--with", PW, "python3", "tools/ops/exam_sitting_check.py", f"http://{BOX}:8810", o("exam-sitting"), issued_file("exam-ui-account.json"), issued_file("exam-api-account.json")], OPS_WT, 900, "staging direct")
    run("Sign-in card with registration closed, program sheet, key release in the page", ["uv", "run", "--with", PW, "python3", "tools/ops/gate_check.py", f"http://{BOX}:8810", o("gate"), issued_file("gate-account.json")], OPS_WT, 600, "staging direct")
run("Older build's caches are removed (kept browser profile, local servers from this branch)", ["uv", "run", "--with", PW, "python3", "tools/ops/cache_check.py", o("cache"), "8252"], OPS_WT, 600, "local")     # --any: a candidate that predates the instance field cannot say "staging"; this script deployed it to staging itself
sacc = os.path.expanduser("~/Developer/crna-builds/overlord-pilot/ops/staging-test-account.json")
if os.path.exists(sacc): run("Student account on two devices over the tailnet name", ["uv", "run", "--with", PW, "python3", "tools/ops/staging_check.py", o("staging-check"), sacc, "--resolve", BOX], OPS_WT, 900, "staging direct")
if os.path.exists(os.path.join(WT, "world", "device-test.html")):
    run("Device-test page (EMULATED phone and tablet)", ["uv", "run", "--with", PW, "python3", "tools/ops/device_test_check.py", f"https://{TSNAME}:8811", o("device-test"), "--resolve", f"{TSNAME}={BOX}"] + (["--account", issued_file("device-test-account.json")] if ISSUED else []), OPS_WT, 900, "staging direct")
else: rows.append({"name": "Device-test page (EMULATED phone and tablet)", "kind": "staging direct", "ran": False, "summary": "world/device-test.html is not in this commit (it is on pilot/ops)", "ok": None})
run("Port scan of the box from the Mac", ["python3", "tools/ops/port_scan.py", BOX, "--json", o("port-scan.json")], OPS_WT, 900, "box")
sh([os.path.join(HUB, "refresh-box-mirror.sh"), "--all"], timeout=1800)      # again: other workers make branches during a run of several hours, and verify.sh counts branches missing from the mirror
run("Hub verification (verify.sh, model generation skipped)", ["bash", os.path.join(HUB, "win", "verify.sh")], OPS_WT, 900, "box", env={**os.environ, "SKIP_GENERATE": "1"},
    expect=lambda code, out: not [l for l in out.splitlines() if l.strip().startswith("FAIL") and "tailnet has no other devices" not in l])

# ---------------------------------------------------------------- 7. timing-budget checks, alone, at the end
if "--staging-only" not in sys.argv:
    import tempfile
    for name, cmd, to in TIMED:
        if not os.path.exists(os.path.join(WT, cmd[cmd.index("python3") + 1])): continue
        scratchT = tempfile.mkdtemp(prefix="overlord-rc-timed-")
        srvT = subprocess.Popen(["node", "server/overlord-server.mjs"], cwd=WT, env={**os.environ, "OVERLORD_PORT": "8252", "OVERLORD_HTTPS_PORT": "0", "OVERLORD_DATA": scratchT, "OVERLORD_TLS_CERT": "", "OVERLORD_TLS_KEY": "", "OVERLORD_ROOT": WT, "OVERLORD_STATIC_DENY": "off"}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            time.sleep(2); a = {"username": "rc-timed", "password": "rc-timed-pass-1"}
            try: urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8252/api/sync/register", data=json.dumps(a).encode(), headers={"content-type": "application/json"}, method="POST"), timeout=20).read()
            except Exception as e: say(f"    could not register the timed-check account: {e}")
            f = os.path.join(OUT, "timed-account.json"); json.dump(a, open(f, "w"))
            run(name, [(f if c == ACCOUNT else c) for c in cmd], WT, to, "local server, candidate checkout, run alone at the end")
        finally:
            srvT.terminate()
            try: srvT.wait(timeout=10)
            except Exception: srvT.kill()
            shutil.rmtree(scratchT, ignore_errors=True)

# ---------------------------------------------------------------- 6. the report
live_after = health(f"http://{BOX}:8800"); stg_after = health(f"http://{BOX}:8810")
code, bk = sh(SSH + ['powershell -NoProfile -Command "Get-Content D:\\backups\\overlord-data\\last-run.json -Raw; (Get-ChildItem C:\\overlord-staging-data\\device-tests -Filter *.json -ErrorAction SilentlyContinue | ForEach-Object { (Get-Content $_.FullName -Raw | ConvertFrom-Json).report.emulated } | Where-Object { $_ -eq $false } | Measure-Object).Count; (tailscale status --json | ConvertFrom-Json).Peer.PSObject.Properties.Name.Count; (tailscale funnel status 2>&1 | Out-String).Trim()"'])
bklines = [l for l in bk.splitlines() if l.strip()]
real_device = next((l.strip() for l in bklines if re.fullmatch(r"\s*\d+\s*", l)), "?")
blockers = []
for r in rows:
    if r["ran"] and r["ok"] is False: blockers.append(f"Check failed: **{r['name']}** (exit {r['exit']}): {r['summary']}  (log: `{r['log']}`)")
    if not r["ran"]: blockers.append(f"Check not run: **{r['name']}**: {r['summary']}")
cset = (stg_after.get("content") or {}).get("set")
if cset is None: blockers.append("Staging does not report its content set: the candidate predates the health fields on `pilot/ops` (merge that branch). It is serving the whole checkout.")
elif cset != "pilot-export" and False: pass
elif cset != "pilot-export": blockers.append("Staging serves the **whole checkout**, not a pilot export (roadmap R7): every file in the repository that is not on the server's deny list can be fetched by address. `tools/pilot_export.mjs` was not in this commit or did not build.")
if stg_after.get("registration", "open") != "closed": blockers.append("Registration on staging is **open**: anyone who can reach the page can create an account. Acceptable on the LAN and the tailnet; must be closed before any public address (`61-overlord-staging.ps1 -Registration closed -TrustProxy`).")
try:
    for path, what in (("data/pilot-original/answer-keys/p61.json", "an answer key"), ("PILOT_EXPORT_MANIFEST.json", "the export manifest")):
        try: st = urllib.request.urlopen(f"http://{BOX}:8810/{path}", timeout=10).status
        except urllib.error.HTTPError as e: st = e.code
        if st == 200: blockers.append(f"Staging serves {what} as a static file to anyone (`/{path}` answered 200). Fixed on `pilot/ops2` (keys behind `/api/pilot/key`); this candidate does not have it.")
except Exception: pass
if real_device.strip() in ("0", "?"): blockers.append("No result from a real phone or tablet has been received by staging (roadmap D1). Every device run so far is emulated. The owner opens the device-test link on the iPad and the phone (steps in REPORT.md).")
blockers.append("Off-LAN access is prepared and not enabled (roadmap D2): the tailnet has no other devices and Funnel is off. The owner chooses option A (Funnel) or B (tailnet only); commands in the runbook.")
try:
    rm = json.load(open(os.path.join(WT, "docs", "pilot", "roadmap.json")))
    open_rows = [r for r in rm["rows"] if str(r.get("built", "")).lower() not in ("yes", "n/a") or str(r.get("blocked", "")).strip()]
except Exception as e: rm = None; open_rows = []
L = []
L.append(f"# Release candidate report, {datetime.datetime.now().strftime('%-d %B %Y %H:%M')} (local time)\n")
L.append(f"Candidate: `{TAG or 'untagged'}` = commit `{commit}` on `{REF}` (\"{subject}\").  ")
L.append(f"Staging: `http://{BOX}:8810` and `https://{TSNAME}:8811`, instance `{stg_after.get('instance', 'not reported')}`, branch `{stg_after.get('branch')}`, content set `{cset or 'not reported'}`, registration `{stg_after.get('registration', 'not reported')}`, {stg_after.get('users')} staging account(s).  ")
same = all(live_before.get(k) == live_after.get(k) for k in ("commit", "branch", "started", "users"))
L.append(f"Live instance on 8800: `{str(live_after.get('commit'))[:7]}` on `{live_after.get('branch')}`, started {live_after.get('started')}; {'identical before and after this run (never restarted)' if same else '**CHANGED during this run: ' + json.dumps(live_before) + ' -> ' + json.dumps(live_after) + '**'}.  ")
L.append("This report lists what ran and what is open. It is not a statement that the build is ready for students; that decision is the owner's.\n")
for n in notes: L.append(f"- Note: {n}")
L.append("\n## Checks\n\nThe 'Where' column says what each check ran against. 'staging' rows are the deployed build on the box (the pilot export), reached through an ssh tunnel to its port 8810 or directly. 'local server' rows ran against a server started on the Mac from the same commit's checkout, because they walk the classic content set, which the export does not contain. Browser: Chromium on the Mac; every phone or tablet run is emulated.\n")
L.append("| Check | Where | Result | Exit | Time | Last line or count |\n|---|---|---|---|---|---|")
for r in rows:
    L.append(f"| {r['name']} | {r['kind']} | {'not run' if not r['ran'] else ('ok' if r['ok'] else '**FAIL**')} | {r.get('exit', '')} | {str(r.get('seconds', '')) + ' s' if r['ran'] else ''} | {r['summary'].replace('|', '/')} |")
ran = [r for r in rows if r["ran"]]
L.append(f"\n{sum(1 for r in ran if r['ok'])} of {len(ran)} checks that ran ended ok; {len(rows) - len(ran)} did not run. Full output of each is beside this file.\n")
L.append("A check's own count decides its result here, not its exit code (some exit 0 with failed lines).\n")
L.append("## Remaining blockers\n")
for b in blockers: L.append(f"- {b}")
if open_rows:
    L.append(f"\n### Roadmap rows not finished ({len(open_rows)} of {len(rm['rows'])} in docs/pilot/roadmap.json at this commit)\n")
    L.append("| ID | Item | Built | Blocked on | Next action | Owner |\n|---|---|---|---|---|---|")
    for r in open_rows: L.append(f"| {r['id']} | {r['item']} | {r.get('built', '')} | {r.get('blocked', '')} | {str(r.get('next', '')).replace('|', '/')} | {r.get('owner', '')} |")
L.append("\n## Box state read at the end\n")
L.append("```\n" + "\n".join(bklines[:12]) + "\n```")
L.append("(the JSON is the last backup run; then the number of non-emulated device-test results on staging, the number of other tailnet devices, and the Funnel state)\n")
report = "\n".join(L) + "\n"
open(f"{OUT}/RC-REPORT.md", "w").write(report); json.dump({"tag": TAG, "commit": commit, "ref": REF, "staging": stg_after, "live": live_after, "rows": rows, "blockers": blockers, "notes": notes}, open(f"{OUT}/rc.json", "w"), indent=1)
shutil.copy(f"{OUT}/RC-REPORT.md", os.path.join(os.path.dirname(os.path.dirname(OUT)) if "/rc/" in OUT else OUT, "RC-REPORT-latest.md"))
say(f"\nreport: {OUT}/RC-REPORT.md")
say(f"{len(blockers)} blocker line(s); {sum(1 for r in ran if not r['ok'])} check(s) failed.")
sys.exit(0)
