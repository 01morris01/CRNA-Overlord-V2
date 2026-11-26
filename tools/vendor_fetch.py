"""vendor_fetch.py: copy the outside fonts and libraries the classic pages use into vendor/, so they load with no internet.
     python3 tools/vendor_fetch.py            (run once, by hand, when a version changes; the results are committed)

What it fetches, and from where (all open licences that permit redistribution; recorded in vendor/README.md and
assets/LICENSES.md):
  fonts      Antonio, Bebas Neue, Inter, JetBrains Mono, Source Sans 3, IBM Plex Mono   SIL Open Font License 1.1
             from fonts.googleapis.com / fonts.gstatic.com, latin and latin-ext subsets only, as woff2
  three.js   r128, the global build the classic map uses                               MIT
  Leaflet    1.9.4: script, stylesheet and the five images the stylesheet names        BSD-2-Clause
             both from cdnjs.cloudflare.com
Nothing about the person running it is sent: plain GETs with a generic browser User-Agent (Google serves woff2 only to one)."""
import os, re, sys, urllib.request, hashlib
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); V = os.path.join(ROOT, "vendor")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r: return r.read()
def put(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True); open(path, "wb").write(data); print(f"  {os.path.relpath(path, ROOT)}  {len(data)} bytes  sha256 {hashlib.sha256(data).hexdigest()[:16]}")

SETS = {      # one stylesheet per page family, named for what uses it
    "classic": "family=Antonio:wght@600;700&family=Bebas+Neue&family=JetBrains+Mono:wght@400;700&family=Inter:wght@400;500;600;700",
    "chart": "family=Source+Sans+3:wght@400;600;700&family=IBM+Plex+Mono:wght@400;500",
}
KEEP = ("latin", "latin-ext")
def fonts():
    seen = {}
    for name, q in SETS.items():
        css = get(f"https://fonts.googleapis.com/css2?{q}&display=swap").decode(); out = []
        for subset, block in re.findall(r"/\* ([a-z0-9-]+) \*/\s*(@font-face\s*\{[^}]*\})", css):
            if subset not in KEEP: continue
            url = re.search(r"url\((https://fonts\.gstatic\.com/[^)]+\.woff2)\)", block).group(1); fam = re.search(r"font-family:\s*'([^']+)'", block).group(1)
            if url not in seen:
                fn = f"{fam.lower().replace(' ', '-')}-{subset}-{len([u for u in seen.values() if u.startswith(fam.lower().replace(' ', '-') + '-' + subset)])}.woff2"; seen[url] = fn; put(os.path.join(V, "fonts", fn), get(url))
            out.append(f"/* {subset} */\n" + block.replace(url, seen[url]))
        put(os.path.join(V, "fonts", f"{name}.css"), ("/* Vendored from Google Fonts by tools/vendor_fetch.py. SIL Open Font License 1.1. Latin and latin-ext subsets only. */\n" + "\n".join(out) + "\n").encode())

def libs():
    c = "https://cdnjs.cloudflare.com/ajax/libs/"
    put(os.path.join(V, "three.r128.min.js"), get(c + "three.js/r128/three.min.js"))
    for f in ("leaflet.min.js", "leaflet.min.css"): put(os.path.join(V, "leaflet@1.9.4", f), get(c + "leaflet/1.9.4/" + f))
    for f in ("layers.png", "layers-2x.png", "marker-icon.png", "marker-icon-2x.png", "marker-shadow.png"): put(os.path.join(V, "leaflet@1.9.4", "images", f), get(c + "leaflet/1.9.4/images/" + f))

if __name__ == "__main__":
    fonts(); libs()
