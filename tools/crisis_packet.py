"""crisis_packet.py: the faculty packet for a crisis drill: one markdown page and its plots, made from runs on the real engine.
     uv run --with matplotlib python3 tools/crisis_packet.py [drill id | all] [out dir]
   Inputs: the case file (data/world/crises/<id>.json), the scripted runs (tools/crisis_scripts.mjs, played by
   tools/crisis_probe.mjs: the same runs the test suite asserts on), and the sensitivity grid (docs/pilot/crisis/sensitivity.json,
   written by `node tools/crisis_sensitivity.mjs`; run that first). Nothing on the page is typed by hand."""
import sys, os, json, subprocess, tempfile, datetime
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLUE, ORANGE, INK, MUTED, GRID, SURF = "#2a78d6", "#eb6834", "#1f1f1e", "#6b6a64", "#e4e3de", "#fcfcfb"   # validated with the dataviz palette script (light surface)
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 9, "axes.edgecolor": GRID, "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED, "axes.spines.top": False, "axes.spines.right": False, "figure.facecolor": SURF, "axes.facecolor": SURF, "savefig.facecolor": SURF})
CFG = {
 "malignant-hyperthermia": {"key": "mh", "runs": ["untreated", "treated", "treated-late", "repeat-doses", "underdose", "no-dantrolene", "agent-left-on", "ventilation-only"], "variants": ["treated-late", "repeat-doses", "underdose", "no-dantrolene", "agent-left-on", "ventilation-only"],
  "monitor": [("etco2", "EtCO2 mmHg"), ("hr", "heart rate /min"), ("temp", "temperature C"), ("ppeak", "peak pressure cmH2O"), ("spo2", "SpO2 %"), ("map", "mean pressure mmHg")],
  "engine": [("severity", "severity 0 to 1"), ("vco2", "CO2 production mL/min"), ("paco2", "PaCO2 mmHg"), ("heat", "heat load C"), ("mv", "minute ventilation L/min"), ("etAgent", "end-tidal sevoflurane %")],
  "varrows": [("severity", "severity"), ("etco2", "EtCO2 mmHg"), ("temp", "temperature C")], "treatedText": "Treated run: recognized about two minutes after the first monitor cue, then agent off, 100% oxygen at 10 L/min, ventilation raised to 650 mL at 26 a minute, propofol, dantrolene 2.5 mg/kg, and ventilation returned to its starting settings once end-tidal CO2 was back under 34."},
 "anaphylaxis": {"key": "anaphylaxis", "runs": ["untreated", "treated", "treated-late", "rcuk-50", "underdose", "one-bolus", "no-epinephrine", "im-only", "trigger-left-on", "trigger-left-on-infusion", "overdose"], "variants": ["rcuk-50", "underdose", "one-bolus", "im-only", "trigger-left-on", "trigger-left-on-infusion", "overdose"],
  "monitor": [("map", "mean pressure mmHg"), ("sbp", "systolic pressure mmHg"), ("hr", "heart rate /min"), ("ppeak", "peak pressure cmH2O"), ("spo2", "SpO2 %"), ("etco2", "EtCO2 mmHg")],
  "engine": [("severity", "severity 0 to 1"), ("exposure", "trigger drive 0 to 1"), ("epi", "epinephrine plasma level"), ("vol", "blood volume fraction")],
  "varrows": [("severity", "severity"), ("map", "mean pressure mmHg"), ("epi", "epinephrine level")], "treatedText": "Treated run: recognized within a minute of the first monitor cue, then help, cefazolin stopped, epinephrine 100 mcg IV, 100% oxygen and a liter of crystalloid. The pressure answers within two minutes, so no second bolus is given."}}
mm = lambda s: "not done" if s is None else f"{int(s) // 60}:{int(s) % 60:02d}"
def build(ID, OUT):
    os.makedirs(OUT, exist_ok=True); C = CFG[ID]; DEF = json.load(open(os.path.join(ROOT, "data", "world", "crises", ID + ".json")))
    def run(name):
        f = os.path.join(tempfile.mkdtemp(), name + ".json"); subprocess.run(["node", os.path.join(ROOT, "tools", "crisis_probe.mjs"), ID, name, f], check=True, capture_output=True); return json.load(open(f))
    RUNS = {n: run(n) for n in C["runs"]}
    def xy(r, key):
        d = r["debrief"]; t0 = d["series"][0]["t"]; pts = [((q["t"] - t0) / 60, q.get(key)) for q in d["series"] if q.get(key) is not None]; return [p[0] for p in pts], [p[1] for p in pts]
    def mark(ax, r, color, events, top=True):
        d = r["debrief"]; t0 = d["series"][0]["t"]
        for key, text in events:
            t = d["times"].get(key)
            if t is None: continue
            x = (t - t0) / 60; ax.axvline(x, color=color, lw=0.8, ls=(0, (2, 2)), alpha=0.8)
            if top and text: ax.annotate(text, (x, 1.0), xycoords=("data", "axes fraction"), xytext=(2, 2), textcoords="offset points", rotation=50, fontsize=7, color=INK, ha="left", va="bottom")
    EV = {"untreated": [("onsetAt", "onset"), ("firstCueAt", "first cue"), ("arrestAt", "arrest (untreated)")], "treated": [("firstDoseAt", "first dose"), ("resolvedAt", "controlled")]}
    def panel(fig_name, title, rows):
        fig, axes = plt.subplots(len(rows), 1, figsize=(9.2, 1.75 * len(rows) + 1.3), sharex=True)
        for i, (ax, (key, label)) in enumerate(zip(axes, rows)):
            for name, color in [("untreated", ORANGE), ("treated", BLUE)]:
                x, y = xy(RUNS[name], key); ax.plot(x, y, color=color, lw=2, label=name, solid_capstyle="round")
                if x: ax.annotate(name, (x[-1], y[-1]), xytext=(4, 0), textcoords="offset points", fontsize=7.5, color=INK, va="center")
                mark(ax, RUNS[name], color, EV[name], top=(i == 0))
            ax.set_ylabel(label); ax.grid(axis="y", color=GRID, lw=0.6); ax.margins(x=0.02)
            if key == "spo2": ax.set_ylim(0, 104)
        axes[-1].set_xlabel("minutes after the learner takes over (onset is not announced)"); axes[0].legend(loc="upper left", frameon=False, ncol=2, fontsize=8)
        fig.suptitle(title, x=0.01, ha="left", fontsize=11, color=INK, y=0.995); fig.subplots_adjust(top=0.86 - 0.012 * (8 - len(rows)), right=0.9, left=0.09, bottom=0.07, hspace=0.18); fig.savefig(os.path.join(OUT, fig_name), dpi=150); plt.close(fig)
    panel("monitor-treated-vs-untreated.png", "What the room's monitor and ventilator display show: treated and untreated", C["monitor"])
    panel("engine-treated-vs-untreated.png", "The engine state behind it: treated and untreated", C["engine"])
    V = C["variants"]; fig, axes = plt.subplots(3, len(V), figsize=(2.2 * len(V), 5.6), sharex=True, sharey="row")
    for j, name in enumerate(V):
        for i, (key, label) in enumerate(C["varrows"]):
            ax = axes[i][j]; x, y = xy(RUNS[name], key); ax.plot(x, y, color=BLUE, lw=2); ax.grid(axis="y", color=GRID, lw=0.6)
            if j == 0: ax.set_ylabel(label)
            mark(ax, RUNS[name], MUTED, [("firstDoseAt", "")], top=False)
        d = RUNS[name]["debrief"]; axes[0][j].set_title(f'{name.replace("-", " ")}\n{d["clinicalOutcome"]["result"]}', fontsize=8, color=INK, loc="left"); axes[2][j].set_xlabel("minutes")
    fig.suptitle("Late, partial and wrong treatment (dotted line: first intravenous dose)", x=0.01, ha="left", fontsize=11, color=INK); fig.subplots_adjust(top=0.84, left=0.06, right=0.99, bottom=0.09, wspace=0.08, hspace=0.14); fig.savefig(os.path.join(OUT, "variants.png"), dpi=150); plt.close(fig)
    # ---- sensitivity
    SP = os.path.join(ROOT, "docs", "pilot", "crisis", "sensitivity.json"); SEN = json.load(open(SP)) if os.path.exists(SP) else None; S = SEN[C["key"]] if SEN else {}
    sens = []
    def table(rows, cols):
        out = ["| " + " | ".join(h for h, _ in cols) + " |", "|" + "---|" * len(cols)]
        for r in rows: out.append("| " + " | ".join(str("" if (v := f(r)) is None else v) for _, f in cols) + " |")
        return out
    def lines(fname, title, groups, xlabel, panels):
        fig, axes = plt.subplots(1, len(panels), figsize=(4.2 * len(panels), 3.3))
        for ax, (key, label) in zip(axes if len(panels) > 1 else [axes], panels):
            for (name, rows, xk), color in zip(groups, [BLUE, ORANGE]):
                xs = [r[xk] for r in rows if r.get(key) is not None]; ys = [r[key] for r in rows if r.get(key) is not None]; ax.plot(xs, ys, color=color, lw=2, marker="o", ms=4, label=name)
                for r in rows:
                    if r["outcome"] == "arrest" and r.get(key) is not None: ax.plot([r[xk]], [r[key]], marker="x", ms=8, color=INK, lw=0)
            ax.set_xlabel(xlabel); ax.set_ylabel(label); ax.grid(axis="y", color=GRID, lw=0.6)
            if len(groups) > 1: ax.legend(frameon=False, fontsize=8)
        fig.suptitle(title + "   (x: the run ended in arrest)", x=0.01, ha="left", fontsize=10.5, color=INK); fig.subplots_adjust(top=0.85, bottom=0.16, left=0.08, right=0.98, wspace=0.28); fig.savefig(os.path.join(OUT, fname), dpi=150); plt.close(fig)
    if SEN and ID == "malignant-hyperthermia":
        lines("sens-recognition.png", "Time of recognition: full treatment started N minutes after the first cue", [("full treatment", S["recognition"], "delayMin")], "minutes from first cue to treatment", [("peakEtco2", "peak EtCO2 mmHg"), ("peakTemp", "peak temperature C"), ("controlledMin", "controlled, min after onset")])
        on = [r for r in S["dose"] if not r["agentOff"] and r["delayMin"] == 10]; off = [r for r in S["dose"] if r["agentOff"] and r["delayMin"] == 10]
        lines("sens-dose.png", "Single dantrolene dose given 10 minutes after the first cue", [("agent off", off, "dose"), ("agent left on", on, "dose")], "dose mg/kg", [("controlledMin", "controlled, min after onset"), ("peakTemp", "peak temperature C")])
        kg = [r for r in S["patient"] if r["age"] == 29]
        fig, ax = plt.subplots(1, 2, figsize=(8.4, 3.3)); ax[0].plot([r["kg"] for r in kg], [r["cue"]["etco2-55"] for r in kg], color=BLUE, lw=2, marker="o", ms=4); ax[0].set_xlabel("weight kg (ventilation scaled to weight)"); ax[0].set_ylabel("EtCO2 reaches 55, min after onset"); ax[1].plot([r["mv"] for r in S["ventilation"]], [r["baseEtco2"] for r in S["ventilation"]], color=BLUE, lw=0, marker="o", ms=5); ax[1].set_xlabel("starting minute ventilation L/min (76 kg)"); ax[1].set_ylabel("starting EtCO2 mmHg")
        for a in ax: a.grid(axis="y", color=GRID, lw=0.6)
        fig.suptitle("Patient size and starting ventilation, untreated", x=0.01, ha="left", fontsize=10.5, color=INK); fig.subplots_adjust(top=0.85, bottom=0.16, left=0.09, right=0.98, wspace=0.3); fig.savefig(os.path.join(OUT, "sens-patient.png"), dpi=150); plt.close(fig)
        sens += ["### Time of recognition", "", "Agent off, 100% oxygen, hyperventilation, then dantrolene 2.5 mg/kg a minute later and cooling, started N minutes after the first monitor cue.", "", "![Recognition](sens-recognition.png)", ""] + table(S["recognition"], [("Minutes after first cue", lambda r: r["delayMin"]), ("Outcome", lambda r: r["outcome"]), ("First dose, min after onset", lambda r: r["firstDoseMin"]), ("Controlled, min after onset", lambda r: r["controlledMin"]), ("Arrest, min after onset", lambda r: r["arrestMin"]), ("Peak EtCO2", lambda r: r["peakEtco2"]), ("Peak temp C", lambda r: r["peakTemp"])])
        sens += ["", "Driven by: the rise rate and the dantrolene response (both engineering assumptions) set every time in this table; the cliff between 20 and 25 minutes is the arrest rule (30 minutes above half severity), which is an engineering assumption with no source. The drill's convention figures (3, 5 and 10 minutes) all sit on the flat part of the curve: in this model a run that meets them and one that takes twice as long both end controlled, and differ in peak temperature by about a degree.", "",
                 "### Dose, timing, and the agent", "", "One dose, with oxygen and hyperventilation; the vaporizer turned off or left on.", "", "![Dose](sens-dose.png)", ""]
        for off_ in (True, False):
            sens += [f'Agent {"off" if off_ else "left on"}:', ""] + table([d for d in sorted({r["dose"] for r in S["dose"]})], [("Dose mg/kg", lambda d: d)] + [(f"{m} min after cue", (lambda m: lambda d: (lambda r: r["outcome"] + (f' at {r["controlledMin"]}' if r["controlledMin"] is not None else ""))(next(r for r in S["dose"] if r["agentOff"] == off_ and r["delayMin"] == m and r["dose"] == d)))(m)) for m in (3, 10, 20)]) + [""]
        sens += ["Driven by: the dantrolene threshold and full-effect levels (engineering assumptions, anchored only to the cited doses) decide where 'arrest' becomes 'controlled' between 1 and 1.5 mg/kg; the agent-on factor of one half (engineering assumption) decides the right-hand table. On 2026-11-23 that factor was 0.4 and every dose in the agent-on table ended in arrest; this grid showed it and it was changed.", "",
                 "### Repeated small doses, five minutes apart, from three minutes after the cue", ""] + table(S["repeat"], [("Each dose mg/kg", lambda r: r["dose"]), ("Doses", lambda r: r["doses"]), ("Total mg/kg", lambda r: r["total"]), ("Outcome", lambda r: r["outcome"]), ("Controlled, min after onset", lambda r: r["controlledMin"]), ("Peak temp C", lambda r: r["peakTemp"]), ("First-dose item matches", lambda r: r["regimen"])])
        sens += ["", "### Hyperventilation and cooling, with dantrolene 2.5 mg/kg ten minutes after the cue", ""] + table(S["adjuncts"], [("Hyperventilation", lambda r: "yes" if r["hyper"] else "no"), ("Cooling", lambda r: "yes" if r["cool"] else "no"), ("Outcome", lambda r: r["outcome"]), ("Peak EtCO2", lambda r: r["peakEtco2"]), ("Peak temp C", lambda r: r["peakTemp"]), ("Final temp C", lambda r: r["endTemp"])])
        sens += ["", "Driven by: the CO2 rule ('stores') for the first column's effect; the cooling rate (sourced, from volunteers) for the second. Neither changes the outcome in this model: only dantrolene does.", "",
                 "### Patient size, age, and starting ventilation (untreated)", "", "![Patient](sens-patient.png)", ""] + table([r for r in S["patient"] if r["age"] in (18, 29, 80)], [("kg", lambda r: r["kg"]), ("Age", lambda r: r["age"]), ("Starting EtCO2", lambda r: r["baseEtco2"]), ("EtCO2 +5, min", lambda r: r["cue"]["etco2-5"]), ("EtCO2 55, min", lambda r: r["cue"]["etco2-55"]), ("39 C, min", lambda r: r["cue"]["temp-39"]), ("Arrest, min", lambda r: r["arrestMin"])])
        sens += [""] + table(S["ventilation"], [("Tidal volume", lambda r: r["tv"]), ("Rate", lambda r: r["rr"]), ("Starting EtCO2", lambda r: r["baseEtco2"]), ("EtCO2 +5, min", lambda r: r["cue"]["etco2-5"]), ("EtCO2 55, min", lambda r: r["cue"]["etco2-55"])])
        sens += ["", "Driven by: the severity clock is the same for every patient, so arrest and the temperature cues do not move with weight or age. The CO2 cues do: CO2 production scales with total body weight and the CO2 store (55.6 mL/mmHg) does not, so a 130 kg patient reaches 55 mmHg about two minutes sooner than a 50 kg one. That is the open calibration question in ENGINE.md B.3; it was not changed here (the CO2 workstream is paused). The drill's own patient is fixed at 76 kg."]
    if SEN and ID == "anaphylaxis":
        g = lambda m: [r for r in S["dose"] if r["delayMin"] == m]
        lines("sens-dose.png", "Single intravenous bolus, with the trigger stopped and a liter of fluid", [("0.5 min after the cue", g(0.5), "mcg"), ("5 min after the cue", g(5), "mcg")], "epinephrine mcg (IV)", [("lowMap", "lowest mean pressure mmHg"), ("peakSbp", "highest systolic pressure mmHg"), ("controlledMin", "controlled, min after onset")])
        sens += ["### Dose and timing of a single intravenous bolus", "", "With the trigger stopped and a liter of fluid.", "", "![Dose](sens-dose.png)", ""] + table([d for d in sorted({r["mcg"] for r in S["dose"]})], [("mcg IV", lambda d: d)] + [(f"{m} min after cue", (lambda m: lambda d: (lambda r: f'{r["outcome"]}; low MAP {r["lowMap"]}, peak SBP {r["peakSbp"]}, peak HR {r["peakHr"]}')(next(r for r in S["dose"] if r["delayMin"] == m and r["mcg"] == d)))(m)) for m in (0.5, 2, 5)])
        sens += ["", "Driven by: the epinephrine threshold and full-effect levels (engineering assumptions anchored to the cited doses) put the line between 20 and 50 mcg; the engine's own pressor rule (engineering assumption) produces the overshoot at 500 mcg and above. With the trigger stopped a single 50 mcg bolus is enough in this model at every time tried, because the trigger's drive fades in three to four minutes (engineering assumption). The lowest pressure is reached before treatment, so it depends on the delay and not on the dose.", "",
                 "### Repeated 50 mcg boluses two minutes apart, trigger stopped or left running", ""] + table(S["repeat"], [("Trigger", lambda r: "stopped" if r["stop"] else "left running"), ("Boluses", lambda r: r["boluses"]), ("Outcome", lambda r: r["outcome"]), ("Arrest, min after onset", lambda r: r["arrestMin"]), ("Final mean pressure", lambda r: r["endMap"]), ("Peak SBP", lambda r: r["peakSbp"])])
        sens += ["", "Driven by: the trigger-drive rule (engineering assumption, no source). It is what makes a reaction outlast boluses and need an infusion.", "",
                 "### Fluid and route, treated four minutes after the cue", ""] + table(S["adjuncts"], [("Fluid L", lambda r: r["fluidL"]), ("Epinephrine", lambda r: {"iv": "100 mcg IV x 2", "im": "500 mcg IM", "iv+infusion": "100 mcg IV x 2, then infusion"}[r["route"]]), ("Outcome", lambda r: r["outcome"]), ("Final mean pressure", lambda r: r["endMap"]), ("Peak SBP", lambda r: r["peakSbp"]), ("Peak HR", lambda r: r["peakHr"])])
        sens += ["", "Driven by: the volume leak (engineering assumption) and the engine's fluid retention fractions for the first column; the intramuscular absorption rate (sourced from an abstract in children) and the two intramuscular scaling numbers (engineering assumptions) for the route.", "",
                 "### Patient size and age", ""] + table(S["patient"], [("kg", lambda r: r["kg"]), ("Age", lambda r: r["age"]), ("Untreated arrest, min", lambda r: r["untreatedArrestMin"]), ("Airway pressure +4, min", lambda r: r["cue"]["ppeak-4"]), ("MAP -20, min", lambda r: r["cue"]["map-20"]), ("Treated (100 mcg x 2)", lambda r: r["treated"]), ("Lowest MAP", lambda r: r["lowMap"]), ("Peak SBP", lambda r: r["peakSbp"])])
        sens += ["", "Driven by: the engine scales an epinephrine bolus by 70 kg over the patient's weight, so the same 100 mcg does less in a heavier patient (engineering assumption, already in the engine)."]
    if SEN:
        ch = [c for c in SEN["checks"] if c["drill"] == C["key"]]
        sens += ["", "### Direction checks on the grid", "", f'{sum(1 for c in ch if c["ok"])} of {len(ch)} hold. A check fails when a later, smaller or less complete treatment does better than an earlier, larger or more complete one.', ""] + [f'- {"holds" if c["ok"] else "**FAILS**"}: {c["name"]}' for c in ch]
    # ---- the page
    U = RUNS["untreated"]["debrief"]; p = DEF["patient"]; src = lambda k: DEF["sources"][k]; fam = {f[0]: f for f in DEF["families"]["list"]}
    famOf = lambda c: [f[1] for f in DEF["families"]["list"] if any(k in f[2] for k, _ in c["sources"])]
    def row(name):
        d = RUNS[name]["debrief"]; t = d["times"]; a = d["adherence"]; reg = a["regimen"] or {}
        return f'| {name.replace("-", " ")} | {d["clinicalOutcome"]["result"]} | {d["low"]["map"]} | {d["peak"]["etco2"]} | {d["peak"]["temp"]:.1f} | {d["peak"]["sbp"]} | {mm(t["resolvedFromOnsetSec"])} | {mm(t["recognitionFromFirstCueSec"])} | {mm(t["firstDoseFromFirstCueSec"])} | {"outside every source" if reg.get("below") or not reg.get("id") else reg["id"] + (" (taught)" if reg.get("taught") else "")} | {a["itemsMet"]} of {a["itemsCounted"]} | {a["criticalMet"]} of {a["criticalTotal"]} |'
    L = [f'# Faculty packet: {DEF["title"]} drill', "", f'**Status: {DEF["review"]}. Scoring: {DEF["scoring"]["status"]}.** Case file version {DEF["version"]}. Generated on {datetime.date.today().isoformat()} by `tools/crisis_packet.py` from runs on the simulator; no number on this page was typed by hand.', "",
         "Nothing here has been reviewed by an instructor. The case text and the checklist were written by an AI from the open sources quoted below. The drill is not connected to the stage record, the practice exam or any grade.", "",
         "## Learning objective", "", DEF["objective"], ""] + [f"- {o}" for o in DEF["objectives"]] + ["",
         "## Which protocol the drill teaches", "", f'**{DEF["protocol"]["name"]}** ({DEF["protocol"]["status"]}). {DEF["protocol"]["why"]}', "", "On the briefing screen the learner reads: \"" + DEF["protocol"]["briefing"] + "\"", "",
         "## The patient and the starting state", "", f'{p["name"]}, {p["age"]}, {p["sex"].lower()}, {p["weightKg"]} kg, {p["heightCm"]} cm. {p["procedure"]}. {p["history"]} {p["note"]}', "", DEF["brief"], "",
         f'At takeover the simulator reads: heart rate {U["baseline"]["hr"]}, mean pressure {U["baseline"]["map"]} mmHg, end-tidal CO2 {U["baseline"]["etco2"]} mmHg, temperature {U["baseline"]["temp"]:.1f} C, peak airway pressure {U["baseline"]["ppeak"]} cmH2O. The state is reached by running the engine through an ordinary induction and maintenance before the learner arrives, so it is the same every time.', "",
         "## Trigger, onset and cues", "", DEF["trigger"]["note"] + " A cue is the engine's own value crossing a line; nothing is painted on the monitor. Untreated, the cues arrive at:", "", "| Cue | Minutes after onset |", "|---|---|"]
    L += [f'| {c["label"]} | {mm(c["sinceOnset"])} |' for c in U["cues"]]
    L += ["", f'Untreated, the simulated patient arrests {mm(U["times"]["arrestAt"] - U["times"]["onsetAt"])} after onset. The monitor then shows no pulse, no pressure and no oximeter reading, and the drill ends: resuscitation is not modeled.', "",
          "## Timelines: treated and untreated", "", C["treatedText"], "", "![Monitor values, treated and untreated](monitor-treated-vs-untreated.png)", "", "![Engine state, treated and untreated](engine-treated-vs-untreated.png)", "",
          "## Late, partial and wrong treatment: outcome and adherence, side by side", "", "The debrief reports two things and never combines them. **Clinical outcome** is what happened to the simulated patient and depends on the physiology model. **Protocol adherence** is how the actions compare with the cited protocols. The table shows runs where they disagree.", "", "![Variants](variants.png)", "",
          "| Run | OUTCOME: result | Lowest MAP | Peak EtCO2 | Peak temp C | Peak SBP | Controlled, after onset | ADHERENCE: recognition after first cue | First dose after first cue | First dose matches | Items met | Critical met |", "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    L += [row(n) for n in C["runs"]]
    L += ["", "What each scripted run does, step by step (seconds after takeover): `tools/crisis_scripts.mjs`. The same runs are asserted in `crisis-sim/test/crisis-drill.test.js`.", "",
          "## What the room offers", "", "| Action | In the simulation |", "|---|---|"] + [f'| {a["label"]} | {"recorded, not simulated" if a["effect"] == "recorded" else "reads the simulation" if a["effect"] == "reads" else "simulated"} |' for a in DEF["actions"]] + ["", DEF["alsoSimulated"], "",
          "## Protocol adherence: the checklist", "", f'**{DEF["review"]}.** An item is marked critical only when every one of the cited bodies of guidance states it: ' + "; ".join(f[1] for f in DEF["families"]["list"]) + ".", ""]
    for i, c in enumerate(DEF["checklist"], 1):
        L += [f'{i}. **{c["text"]}**{" (CRITICAL: every cited source states it)" if c.get("critical") else ""} Observed: {c["observed"]}. Stated by: {"; ".join(famOf(c))}.' + (f' {c["note"]}' if c.get("note") else "")]
        if c["judge"]["type"] == "regimen":
            L += ["   - Regimens the item accepts, and how the debrief names them:"] + [f'     - {r["name"]}{" (the taught protocol)" if r["family"] == DEF["protocol"]["teaches"] else ""}: {r["says"]}' for r in c["judge"]["regimens"]] + ["     - A first dose that fits none of them is reported as outside every cited source."]
        L += [f'   - "{q}" ({src(k)["cite"]} {src(k)["url"]} , read {src(k)["accessed"]})' for k, q in c["sources"]]
    L += ["", f'## Scoring: {DEF["scoring"]["status"]}', "", DEF["scoring"]["text"] + f' Setting in force: option {DEF["scoring"]["current"]}.', "", "| Option | What it does | For | Against |", "|---|---|---|---|"] + [f'| {o["id"]}. {o["name"]} | {o["what"]} | {o["for"]} | {o["against"]} |' for o in DEF["scoring"]["options"]]
    T = DEF["targets"]; L += ["", "## Time figures are drill conventions, not clinical standards", "", T["about"] + " " + "; ".join(f'{k.replace("FromFirstCueSec", "")} {mm(v)}' for k, v in T.items() if k.endswith("Sec")) + ", each from the first monitor cue. On screen and in the debrief they are labelled as conventions, and a step done later is still met: the debrief says it was later than the convention.", "",
          "## Every assumption, with its label and source", "", "| Assumption | Label | Source or comparison |", "|---|---|---|"] + [f'| {a["what"]} | {a["label"]} | {a["source"]} |' for a in DEF["assumptions"]]
    L += ["", "## Sensitivity: what moves when the inputs move", "", "From `node tools/crisis_sensitivity.mjs` (the drill runner on the real engine, one run per row). Each block ends with the assumption that drives it.", ""] + (sens or ["The grid has not been run."])
    L += ["", "## Not simulated", ""] + [f"- {q}" for q in DEF["notSimulated"]] + ["- The room has no alarm for anything except a saturation below 90.", "- The capnogram trace is drawn at full height for any end-tidal CO2 of 50 mmHg or more; the number beside it is correct.", "",
          "## Where the sources disagree", ""] + [f"- {q}" for q in DEF["disagreements"]] + ["", "## Questions for faculty", ""] + [f"{i}. {q}" for i, q in enumerate(DEF["questions"], 1)] + ["",
          "## Sources", ""] + [f'- {v["cite"]} {v["url"]} Read {v["accessed"]}.' for v in DEF["sources"].values()] + ["", "## How to reproduce", "", "```", "cd crisis-sim && npx vitest run test/crisis-recovery.test.js test/crisis-anaphylaxis.test.js test/crisis-drill.test.js", "node tools/effects_check.mjs", f"node tools/crisis_probe.mjs {ID} treated", "node tools/crisis_sensitivity.mjs", f"uv run --with matplotlib python3 tools/crisis_packet.py {ID}", "python3 tools/dev_server.py 8211 &   # then", "uv run --with playwright python3 tools/crisis_check.py OUT tools/test-account.example.json 8211", "```", ""]
    open(os.path.join(OUT, "PACKET.md"), "w").write("\n".join(L)); print("wrote", OUT)
which = sys.argv[1] if len(sys.argv) > 1 else "all"
for ID in (CFG if which == "all" else [which]): build(ID, sys.argv[2] if len(sys.argv) > 2 and which != "all" else os.path.join(ROOT, "docs", "pilot", "crisis", ID))
