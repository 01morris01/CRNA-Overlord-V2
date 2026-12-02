"""review_larynx_three.py: the FINISHED larynx_view.glb in three.js r170 in Chrome (Metal), from its `eye` anchor, with the
finished laryngoscopes seated by its `blade_pose` extras, its morph targets driven, and its structure ids drawn.

   uv run --with playwright --with pillow python3 tools/props/airway/review_larynx_three.py larynx_view.glb OUTDIR

Writes OUTDIR/panels/three_*.png, OUTDIR/07-three.png (the six of them at original resolution, captioned) and
OUTDIR/three_report.json (what the loader found: morph target names, the material's maps, the _structure attribute, vertex
and triangle counts). Proof that the file survives the runtime's loader, not a judgement of the look."""
import base64, functools, http.server, json, os, socketserver, sys, tempfile, threading
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
MAC = {'mouth_open': 1, 'tongue_compress': 1, 'tongue_left': 1, 'glottis_open': 1}
VIEWS = [('mouth', 'mouth_open 1, tongue at rest, no blade; frame 110 mm at the teeth', {'mouth_open': 1}, 110, None, False),
         ('mac_lift_040', 'Macintosh seated, epiglottis_lift 0.4 (lift_mid 0.96); frame 34 mm', dict(MAC, epiglottis_lift=0.4), 34, 'mac', False),
         ('mac_lift_100', 'Macintosh seated, epiglottis_lift 1; frame 34 mm', dict(MAC, epiglottis_lift=1), 34, 'mac', False),
         ('miller_lift_100', 'Miller seated, tongue_compress 1, epiglottis_lift 1; frame 34 mm', dict(MAC, tongue_left=0, epiglottis_lift=1), 34, 'miller', False),
         ('closed_posterior', 'Macintosh, lift 1, glottis_open 0, larynx_posterior 1; frame 24 mm', dict(MAC, epiglottis_lift=1, glottis_open=0, larynx_posterior=1), 24, 'mac', False),
         ('ids', 'the _STRUCTURE ids of the same mesh in the same pose as the third picture (blade hidden): yellow epiglottis, magenta arytenoids, cyan posterior folds, blue anterior folds, green trachea, orange oesophageal inlet, red tongue, violet palate and uvula, grey other', dict(MAC, epiglottis_lift=1), 34, 'mac', True)]


def main():
    glb = os.path.abspath(sys.argv[1]); out = sys.argv[2]; os.makedirs(os.path.join(out, 'panels'), exist_ok=True); webroot = tempfile.mkdtemp(prefix='larynxreview_'); A = os.path.dirname(glb)
    os.symlink(glb, os.path.join(webroot, 'larynx_view.glb')); os.symlink(os.path.join(HERE, 'review_larynx_three.html'), os.path.join(webroot, 'review.html'))
    for k in ('mac', 'miller'): os.symlink(os.path.join(HERE, '..', '..', '..', 'assets', 'models', 'airway', 'laryngoscope_%s.glb' % k), os.path.join(webroot, k + '.glb'))
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=webroot)); port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start(); S = int(os.environ.get('LARYNX_SIZE', '1600'))
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': S, 'height': S}, service_workers='block'); logs = []
        pg.on('console', lambda m: logs.append(m.text)); pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
        pg.goto('http://127.0.0.1:%d/review.html?file=/larynx_view.glb&mac=/mac.glb&miller=/miller.glb&size=%d' % (port, S))
        try: pg.wait_for_function('window.READY === true', timeout=90000)
        except Exception: print('\n'.join(logs)); raise
        rep = pg.evaluate('window.REPORT'); rep['bytes'] = os.path.getsize(glb); json.dump(rep, open(os.path.join(out, 'three_report.json'), 'w'), indent=1); print('REPORT', json.dumps(rep)[:1500])
        for name, cap, w, width, blade, ids in VIEWS:
            pg.evaluate('([w, mm, b, ids]) => window.setView(w, mm, b, ids)', [w, width, blade, ids]); pg.wait_for_timeout(150); pg.evaluate('([w, mm, b, ids]) => window.setView(w, mm, b, ids)', [w, width, blade, ids])
            data = pg.evaluate("() => document.querySelector('canvas').toDataURL('image/png')")
            f = os.path.join(out, 'panels', 'three_%s.png' % name); open(f, 'wb').write(base64.b64decode(data.split(',')[1])); print('SHOT', f)
        for l in logs:
            if 'warn' in l.lower() or 'error' in l.lower(): print('  console:', l[:300])
        b.close()
    httpd.shutdown()
    sys.path.insert(0, HERE); import review_larynx
    review_larynx.grid(out, '07-three.png', '07 the finished larynx_view.glb in three.js r%s (Draco, sparse quantized morph targets, WebP), from the eye anchor. Unreviewed; not accepted.' % rep['three'],
                       [('three_%s.png' % v[0], v[1]) for v in VIEWS], 3)


if __name__ == '__main__':
    main()
