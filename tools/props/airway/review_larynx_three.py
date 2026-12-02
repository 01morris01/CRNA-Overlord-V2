"""review_larynx_three.py: screenshots of the FINISHED larynx_view.glb in three.js r170 in Chrome (Metal), from its `eye` anchor.

   uv run --with playwright python3 tools/props/airway/review_larynx_three.py larynx_view.glb OUTDIR

Writes three_lift_000.png, three_lift_100.png, three_cl_1.png, three_closed.png and three_report.json (what the loader found:
morph target names, the material's maps, vertex and triangle counts). Proof of survival only, not a judgement of the look."""
import base64, functools, http.server, json, os, socketserver, sys, tempfile, threading
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
VIEWS = [('lift_000', {'epiglottis_lift': 0, 'glottis_open': 1}, 1), ('lift_100', {'epiglottis_lift': 1, 'glottis_open': 1}, 1),
         ('cl_1', {'epiglottis_lift': 1, 'glottis_open': 1, 'larynx_posterior': 1}, 1.6), ('closed', {'epiglottis_lift': 1, 'glottis_open': 0}, 1.6)]


def main():
    glb = os.path.abspath(sys.argv[1]); out = sys.argv[2]; os.makedirs(out, exist_ok=True); webroot = tempfile.mkdtemp(prefix='larynxreview_')
    os.symlink(glb, os.path.join(webroot, 'larynx_view.glb')); os.symlink(os.path.join(HERE, 'review_larynx_three.html'), os.path.join(webroot, 'review.html'))
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=webroot)); port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': 800, 'height': 800}, service_workers='block'); logs = []
        pg.on('console', lambda m: logs.append(m.text)); pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
        pg.goto('http://127.0.0.1:%d/review.html?file=/larynx_view.glb%s' % (port, os.environ.get('LARYNX_QUERY', '')))
        try: pg.wait_for_function('window.READY === true', timeout=60000)
        except Exception: print('\n'.join(logs)); raise
        rep = pg.evaluate('window.REPORT'); json.dump(rep, open(os.path.join(out, 'three_report.json'), 'w'), indent=1); print('REPORT', json.dumps(rep))
        for name, w, zoom in VIEWS:
            pg.evaluate('([w, z]) => window.setView(w, z)', [w, zoom]); data = pg.evaluate("() => document.querySelector('canvas').toDataURL('image/png')")
            f = os.path.join(out, 'three_%s.png' % name); open(f, 'wb').write(base64.b64decode(data.split(',')[1])); print('SHOT', f)
        for l in logs:
            if 'warn' in l.lower() or 'error' in l.lower(): print('  console:', l[:300])
        b.close()
    httpd.shutdown()


if __name__ == '__main__':
    main()
