"""kit_review_gate_check.py: the kit-based spinal draft reaches reviewer accounts only.
     uv run --with playwright==1.65.2 python3 tools/kit_review_gate_check.py OUT_DIR PORT
   Starts the real server (server/overlord-server.mjs) on PORT with a fresh data folder and one named reviewer
   (OVERLORD_REVIEWERS), registers a student and the reviewer, and checks:
     API: signed out 401; student 403; reviewer 200 with the draft; any method but GET refused; the file is not served as a
          static path (server/..., and odd spellings of it); the draft's text is in no file the static half serves
          (every tracked file outside server/, docs/, tools/ is searched for its marker and step wording)
     page, as the student: no offer in the procedure room; with ?kitDraft=1, ?review=1, a #hash; a console call to open it;
          a save edited to claim review rights and reloaded; a forged localStorage draft; the student's spinal case unchanged
     page, as the reviewer: the offer is drawn; the draft opens with 15 steps and two trays; doing every step saves nothing
   Writes OUT_DIR/kit_review_gate.json and exits 1 on any failure."""
import sys, os, json, subprocess, tempfile, time, urllib.request, urllib.error, shutil
from playwright.sync_api import sync_playwright
OUT, PORT = sys.argv[1], int(sys.argv[2]); os.makedirs(OUT, exist_ok=True)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..')); B = f"http://127.0.0.1:{PORT}"
DATA = tempfile.mkdtemp(prefix='r3gate-'); R = []
def ok(name, cond, detail=''): R.append({'check': name, 'pass': bool(cond), 'detail': str(detail)[:300]}); print(('PASS ' if cond else 'FAIL ') + name, '' if cond else detail)
env = {**os.environ, 'OVERLORD_PORT': str(PORT), 'OVERLORD_HTTPS_PORT': str(PORT + 1000), 'OVERLORD_DATA': DATA, 'OVERLORD_REVIEWERS': 'r3-reviewer', 'OVERLORD_REGISTRATION': 'open'}
srv = subprocess.Popen(['node', 'server/overlord-server.mjs'], cwd=ROOT, env=env, stdout=open(os.path.join(OUT, 'server.log'), 'w'), stderr=subprocess.STDOUT)
def http(path, method='GET', token=None, body=None):
    req = urllib.request.Request(B + path, method=method, data=None if body is None else json.dumps(body).encode(), headers={**({'authorization': 'Bearer ' + token} if token else {}), **({'content-type': 'application/json'} if body is not None else {})})
    try:
        with urllib.request.urlopen(req, timeout=20) as r: return r.status, r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
try:
    for _ in range(60):
        try:
            if http('/api/sync/health')[0] == 200: break
        except Exception: time.sleep(0.5)
    DRAFT = json.load(open(os.path.join(ROOT, 'server/review/spinal-kit-draft.json'))); MARK = DRAFT['marker']
    toks = {}
    for u in ('r3-student', 'r3-reviewer'):
        st, b = http('/api/sync/register', 'POST', body={'username': u, 'password': 'gate-check-pw-1'}); toks[u] = json.loads(b).get('token'); ok(f'register {u}', st == 200 and toks[u], b[:200])
    st, b = http('/api/review/spinal-kit'); ok('signed out: 401', st == 401, st)
    st, b = http('/api/review/spinal-kit', token='not-a-token'); ok('forged token: 401', st == 401, st)
    st, b = http('/api/review/spinal-kit', token=toks['r3-student']); ok('student: 403', st == 403 and MARK.encode() not in b, st)
    st, b = http('/api/review/spinal-kit', 'POST', token=toks['r3-student'], body={'reviewer': True}); ok('student POST: refused', st in (403, 405) and MARK.encode() not in b, st)
    st, b = http('/api/review/access', token=toks['r3-student']); ok('student access probe: 200, reviewer false, no draft', st == 200 and json.loads(b).get('reviewer') is False and MARK.encode() not in b, (st, b[:120]))
    st, b = http('/api/review/access', token=toks['r3-reviewer']); ok('reviewer access probe: 200, reviewer true, no draft', st == 200 and json.loads(b).get('reviewer') is True and MARK.encode() not in b, (st, b[:120]))
    st, b = http('/api/review/spinal-kit', token=toks['r3-reviewer']); j = json.loads(b) if st == 200 else {}
    ok('reviewer: 200 with the draft', st == 200 and j.get('item', {}).get('marker') == MARK and len(j['item']['steps']) == 15, st)
    for path in ('/server/review/spinal-kit-draft.json', '/SERVER/review/spinal-kit-draft.json', '/server./review/spinal-kit-draft.json', '/world/../server/review/spinal-kit-draft.json', '/server%2Freview%2Fspinal-kit-draft.json'):
        st, b = http(path); ok(f'static {path}: not served', MARK.encode() not in b, st)
    words = [MARK, DRAFT['steps'][4]['text'], DRAFT['steps'][6]['uncertainty'][:60], DRAFT['questions'][1][:50]]
    tracked = subprocess.run(['git', '-C', ROOT, 'ls-files'], capture_output=True, text=True).stdout.split('\n'); hits = []
    for p in tracked:
        if not p or p.split('/')[0] in ('server', 'docs', 'tools') or p.endswith(('.glb', '.png', '.jpg', '.mp3', '.wav', '.npy', '.bin', '.ktx2', '.webp', '.mp4')): continue
        try: t = open(os.path.join(ROOT, p), encoding='utf8', errors='ignore').read()
        except Exception: continue
        if any(w in t for w in words): hits.append(p)
    ok('draft text is in no statically served file', not hits, hits)

    WORLD = "window.__ov && __ov.world && __ov.places && __ov.neuraxial && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
    with sync_playwright() as p:
        br = p.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
        def session(user, query='', pre=None):
            pg = br.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block').new_page()
            pg.goto(B + '/world/blank.html')
            pg.evaluate("""async ([u, pw]) => { const a = await import('/core/auth.js'); const r = await a.loginUser(u, pw); const s = await import('/world/js/save.js'); const st = s.load(); st.character ||= { name: 'Tester', person: 'coat', colour: 'asmade' }; s.save(st); localStorage.setItem('overlord_world_mute', '1'); return r; }""", [user, 'gate-check-pw-1'])
            if pre: pg.evaluate(pre)
            pg.goto(B + '/world/?go=procedure' + query); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(2500)
            if not pg.locator('#wPlace [data-a="start"]').count(): pg.evaluate("__ov.neuraxial.open.procedure()"); pg.wait_for_timeout(1500)
            return pg
        # the student, five ways in
        for label, q, pre in [('plain', '', None), ('?kitDraft=1', '&kitDraft=1', None), ('?review=1#kit', '&review=1&reviewer=1#kit-review', None),
                              ('edited save', '', "async () => { const s = await import('/world/js/save.js'); const st = s.load(); (st.game ||= {}).review = { spinalKit: true, reviewer: true }; st.reviewer = true; s.save(st); }"),
                              ('forged draft in storage', '', "() => { localStorage.setItem('nxKitDraft', JSON.stringify({ ok: true, item: { steps: [] } })); localStorage.setItem('overlord_reviewer', '1'); }")]:
            pg = session('r3-student', q, pre); pg.wait_for_timeout(1500)
            ok(f'student ({label}): no offer', pg.locator('.nx-kit-offer').count() == 0, pg.locator('.nx-kit-offer').count())
            res = pg.evaluate("async () => { const k = __ov.neuraxial.kitReview; const a = k.open(); const d = await k.load(); return { a, d: !!d, status: k.status, dialog: !!document.getElementById('nxKitReview') }; }")
            ok(f'student ({label}): console open refused', res['a'] == 'not available' and not res['d'] and not res['dialog'] and res['status'] == 'not-reviewer', res)
            html = pg.content(); ok(f'student ({label}): no draft text in the page', MARK not in html and DRAFT['steps'][4]['text'] not in html)
            if label == 'plain':
                stages = pg.evaluate("(async () => (await import('/world/js/neuraxial_case.js')).STAGES.spinal)()")
                ok('student spinal case stages unchanged', stages == ['brief', 'position', 'landmarks', 'sterile', 'local', 'needle', 'dose', 'care', 'done'], stages)
            pg.context.close()
        # the reviewer
        pg = session('r3-reviewer'); pg.wait_for_selector('.nx-kit-offer', timeout=20000); ok('reviewer: offer drawn', pg.locator('.nx-kit-offer').count() == 1)
        before = pg.evaluate("JSON.stringify(__ov.state.game.neuraxial || {})")
        pg.locator('[data-kit-review]').click(); pg.wait_for_selector('#nxKitReview'); ok('reviewer: draft opens with 15 steps and 2 trays', pg.locator('#nxKitReview .nx-kit-steps > li').count() == 15 and pg.locator('#nxKitReview [data-tray]').count() == 2)
        pg.screenshot(path=os.path.join(OUT, 'kit-review-tray-closed.png'))
        pg.locator('#nxKitReview [data-wrap="outer"]').click(); pg.locator('#nxKitReview [data-wrap="open"]').click(); pg.screenshot(path=os.path.join(OUT, 'kit-review-tray-open.png'))
        for _ in range(15): pg.locator('#nxKitReview [data-do]').first.click()
        ok('reviewer: every step done', pg.locator('#nxKitReview .nx-kit-steps > li.done').count() == 15)
        pg.screenshot(path=os.path.join(OUT, 'kit-review-done.png'), full_page=True)
        after = pg.evaluate("JSON.stringify(__ov.state.game.neuraxial || {})"); ok('reviewer: nothing saved to the neuraxial record', before == after)
        br.close()
finally:
    srv.terminate(); shutil.rmtree(DATA, ignore_errors=True)
json.dump({'checks': R, 'passed': sum(r['pass'] for r in R), 'of': len(R)}, open(os.path.join(OUT, 'kit_review_gate.json'), 'w'), indent=1)
print(f"{sum(r['pass'] for r in R)} of {len(R)}"); sys.exit(0 if all(r['pass'] for r in R) else 1)
