#!/usr/bin/env python3
"""port_scan.py: which TCP ports on the box answer from THIS machine, and are they the intended ones?

    python3 tools/ops/port_scan.py [HOST] [--json OUT.json] [--expect tools/ops/expected_ports.json]

A full connect scan of 1-65535, twice (standard library only, about three minutes on the LAN). A port "answers" when the TCP
handshake completes. Every open port is compared with tools/ops/expected_ports.json; a port that is open and not in that
list fails the run, and so does an Overlord port that should be open and is not. For the HTTP(S) ports it also asks
/api/sync/health, so "8810 is open" is tied to "8810 is the staging instance".

This is a scan of a machine the owner runs, from inside their own network. It says what answers from where the scan ran
(here: the LAN). It does not say what answers from the internet; that is the router's and Tailscale's business."""
import asyncio, errno, json, resource, ssl, subprocess, sys, time, urllib.request, os

HOST = next((a for a in sys.argv[1:] if not a.startswith("--") and not a.endswith(".json")), "192.168.1.78")
def opt(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default
EXPECT = opt("--expect", os.path.join(os.path.dirname(os.path.abspath(__file__)), "expected_ports.json"))
OUT = opt("--json")

async def probe(port, sem, timeout=0.8):
    async with sem:
        for attempt in range(3):
            try:
                r, w = await asyncio.wait_for(asyncio.open_connection(HOST, port), timeout)
                w.close()
                try: await w.wait_closed()
                except Exception: pass
                return port
            except OSError as e:
                if e.errno in (errno.EMFILE, errno.ENFILE, errno.ENOBUFS, errno.EADDRNOTAVAIL):      # our own limits, not the port's answer: wait and ask again
                    await asyncio.sleep(0.5); continue
                return None
            except Exception:
                return None
        raise SystemExit(f"could not open a socket to test port {port}: the scan would be incomplete")

async def scan():
    sem = asyncio.Semaphore(600)
    found = await asyncio.gather(*(probe(p, sem) for p in range(1, 65536)))
    return sorted(p for p in found if p)

def health(port):
    for scheme in ("http", "https"):
        try:
            ctx = ssl._create_unverified_context() if scheme == "https" else None
            with urllib.request.urlopen(f"{scheme}://{HOST}:{port}/api/sync/health", timeout=4, context=ctx) as r:
                j = json.loads(r.read().decode())
                if j.get("sync") is True: return {"scheme": scheme, "instance": j.get("instance", "not reported (the build predates the field)"), "commit": (j.get("commit") or "")[:7], "branch": j.get("branch")}
        except Exception:
            pass
    return None

soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
if soft < 4096: resource.setrlimit(resource.RLIMIT_NOFILE, (min(4096, hard), hard))
def owner(port):
    """Ask the box which process is listening on a port (needs the ssh key; returns None when it cannot be asked)."""
    try:
        cmd = f"$l = Get-NetTCPConnection -State Listen -LocalPort {int(port)} -ErrorAction SilentlyContinue | Select-Object -First 1; if ($l) {{ (Get-Process -Id $l.OwningProcess).ProcessName }}"
        r = subprocess.run(["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "-i", os.path.expanduser("~/.ssh/id_ed25519"), f"User 11@{HOST}", f'powershell -NoProfile -Command "{cmd}"'], capture_output=True, text=True, timeout=30)
        return r.stdout.strip() or None
    except Exception:
        return None

t0 = time.time()
first = asyncio.run(scan())
second = asyncio.run(scan())            # twice: a dropped SYN on a busy network must not hide a port
open_ports = sorted(set(first) | set(second))
exp = json.load(open(EXPECT))
known = {int(k): v for k, v in exp["ports"].items()}
must = [int(p) for p in exp["must_be_open"]]
print(f"=== port scan of {HOST} from this machine: 1-65535, two passes, {time.time() - t0:.0f} s ===")
bad = 0; rows = []
for p in open_ports:
    what = known.get(p); h = health(p) if (what or {}).get("overlord") or what is None else None
    line = f"  {'PASS' if what else 'FAIL'}  {p:<6} {(what['what'] + (' [temporary]' if what.get('temporary') else '')) if what else 'NOT IN THE EXPECTED LIST'}"
    if what and what.get("overlord"):
        want = what["overlord"]; got = (h or {}).get("instance", "no health answer")
        ok = bool(h) and (got.startswith(want) or got.startswith("not reported"))        # an older build cannot name its instance; the port and the commit are printed
        line = f"  {'PASS' if ok else 'FAIL'}  {p:<6} {what['what']}: health says instance {got}" + (f", {h['commit']} on {h['branch']}" if h else "")
        if not ok: bad += 1
    elif not what:
        proc = owner(p); temp = exp.get("temporary_processes", {}).get(proc or "")
        if temp and not h:
            what = {"what": temp, "temporary": True, "process": proc}
            line = f"  PASS  {p:<6} {temp} [temporary; process {proc}]"
        else:
            bad += 1; line += f" (process on the box: {proc or 'could not be asked'})"
            if h: line += f" (an Overlord server answers here: {h})"
    print(line); rows.append({"port": p, "expected": bool(what), "what": (what or {}).get("what"), "health": h})
for p in must:
    if p not in open_ports: bad += 1; print(f"  FAIL  {p:<6} should be open and is not"); rows.append({"port": p, "expected": True, "open": False})
print(f"\n{len(open_ports)} open port(s); {'every one is in the expected list' if not bad else str(bad) + ' problem(s)'}.")
if OUT: json.dump({"host": HOST, "at": time.strftime("%Y-%m-%dT%H:%M:%S"), "from": "LAN", "open": open_ports, "rows": rows, "problems": bad}, open(OUT, "w"), indent=2)
sys.exit(1 if bad else 0)
