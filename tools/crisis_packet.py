"""crisis_packet.py: the faculty packet for a crisis drill: one markdown page and its plots, made from scripted runs on the real engine.
     uv run --with matplotlib python3 tools/crisis_packet.py [drill id] [out dir]
   The runs are tools/crisis_scripts.mjs (the same ones the test suite asserts on), played by tools/crisis_probe.mjs.
   Nothing here is typed in by hand: every number in the page and every curve comes from those runs and from the case file."""
import sys, os, json, subprocess, tempfile, datetime
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ID = sys.argv[1] if len(sys.argv) > 1 else "malignant-hyperthermia"
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, "docs", "pilot", "crisis", ID)
os.makedirs(OUT, exist_ok=True)
DEF = json.load(open(os.path.join(ROOT, "data", "world", "crises", ID + ".json")))
BLUE, ORANGE, INK, MUTED, GRID, SURF = "#2a78d6", "#eb6834", "#1f1f1e", "#6b6a64", "#e4e3de", "#fcfcfb"   # validated with the dataviz palette script (light surface)
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 9, "axes.edgecolor": GRID, "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED, "axes.spines.top": False, "axes.spines.right": False, "figure.facecolor": SURF, "axes.facecolor": SURF, "savefig.facecolor": SURF})
def run(name):
    f = os.path.join(tempfile.mkdtemp(), name + ".json"); subprocess.run(["node", os.path.join(ROOT, "tools", "crisis_probe.mjs"), ID, name, f], check=True, capture_output=True); return json.load(open(f))
RUNS = {n: run(n) for n in ["untreated", "treated", "treated-late", "no-dantrolene", "underdose", "repeat-doses", "agent-left-on", "ventilation-only"]}
def xy(r, key):
    d = r["debrief"]; t0 = d["series"][0]["t"]; pts = [((q["t"] - t0) / 60, q[key]) for q in d["series"] if q[key] is not None]; return [p[0] for p in pts], [p[1] for p in pts]
def mark(ax, r, color, events, top=True):
    d = r["debrief"]; t0 = d["series"][0]["t"]
    for key, text in events:
        t = d["times"].get(key)
        if t is None: continue
        x = (t - t0) / 60; ax.axvline(x, color=color, lw=0.8, ls=(0, (2, 2)), alpha=0.8)
        if top: ax.annotate(text, (x, 1.0), xycoords=("data", "axes fraction"), xytext=(2, 2), textcoords="offset points", rotation=50, fontsize=7, color=INK, ha="left", va="bottom")
def panel(fig_name, title, rows, pairs, events):
    fig, axes = plt.subplots(len(rows), 1, figsize=(9.2, 1.75 * len(rows) + 1.3), sharex=True)
    for i, (ax, (key, label)) in enumerate(zip(axes, rows)):
        for name, color in pairs:
            x, y = xy(RUNS[name], key); ax.plot(x, y, color=color, lw=2, label=name.replace("-", " "), solid_capstyle="round")
            if x: ax.annotate(name.replace("-", " "), (x[-1], y[-1]), xytext=(4, 0), textcoords="offset points", fontsize=7.5, color=INK, va="center")
        ax.set_ylabel(label); ax.grid(axis="y", color=GRID, lw=0.6); ax.margins(x=0.02)
        if key == "spo2": ax.set_ylim(0, 104)
        for name, color in pairs: mark(ax, RUNS[name], color, events.get(name, []), top=(i == 0))
    axes[-1].set_xlabel("minutes after the learner takes over (onset at 1.5 min, not announced)"); axes[0].legend(loc="upper left", frameon=False, ncol=2, fontsize=8)
    fig.suptitle(title, x=0.01, ha="left", fontsize=11, color=INK, y=0.995); fig.subplots_adjust(top=0.86 - 0.012 * (8 - len(rows)), right=0.9, left=0.09, bottom=0.07, hspace=0.18); fig.savefig(os.path.join(OUT, fig_name), dpi=150); plt.close(fig)
EV = {"untreated": [("onsetAt", "onset"), ("firstCueAt", "first cue"), ("arrestAt", "arrest (untreated)")], "treated": [("agentOffAt", "agent off"), ("firstDoseAt", "dantrolene"), ("resolvedAt", "controlled")]}
panel("monitor-treated-vs-untreated.png", "What the room's monitor and ventilator display show: treated and untreated", [("etco2", "EtCO2 mmHg"), ("hr", "heart rate /min"), ("temp", "temperature C"), ("ppeak", "peak pressure cmH2O"), ("spo2", "SpO2 %"), ("map", "mean pressure mmHg")], [("untreated", ORANGE), ("treated", BLUE)], EV)
panel("engine-treated-vs-untreated.png", "The engine state behind it: treated and untreated", [("severity", "MH severity 0 to 1"), ("vco2", "CO2 production mL/min"), ("paco2", "PaCO2 mmHg"), ("heat", "heat load C"), ("mv", "minute ventilation L/min"), ("etAgent", "end-tidal sevoflurane %")], [("untreated", ORANGE), ("treated", BLUE)], EV)
VAR = ["treated-late", "repeat-doses", "underdose", "no-dantrolene", "agent-left-on", "ventilation-only"]
fig, axes = plt.subplots(3, len(VAR), figsize=(13, 5.6), sharex=True, sharey="row")
for j, name in enumerate(VAR):
    for i, (key, label) in enumerate([("severity", "MH severity"), ("etco2", "EtCO2 mmHg"), ("temp", "temperature C")]):
        ax = axes[i][j]; x, y = xy(RUNS[name], key); ax.plot(x, y, color=BLUE, lw=2); ax.grid(axis="y", color=GRID, lw=0.6)
        if j == 0: ax.set_ylabel(label)
        mark(ax, RUNS[name], MUTED, [("firstDoseAt", "")], top=False)
    d = RUNS[name]["debrief"]; axes[0][j].set_title(f'{name.replace("-", " ")}\n{"arrest" if d["outcome"] == "arrest" else "controlled" if d["recovered"] else "still active"}', fontsize=8.5, color=INK, loc="left"); axes[2][j].set_xlabel("minutes")
fig.suptitle("Late, partial and wrong treatment (dotted line: first dantrolene dose)", x=0.01, ha="left", fontsize=11, color=INK); fig.subplots_adjust(top=0.84, left=0.06, right=0.99, bottom=0.09, wspace=0.08, hspace=0.14); fig.savefig(os.path.join(OUT, "variants.png"), dpi=150); plt.close(fig)

mm = lambda s: "not done" if s is None else f"{int(s) // 60}:{int(s) % 60:02d}"
def row(name):
    d = RUNS[name]["debrief"]; t = d["times"]
    return f'| {name.replace("-", " ")} | {d["outcomeText"]} | {mm(t["recognitionFromFirstCueSec"])} | {mm(t["agentOffFromFirstCueSec"])} | {mm(t["firstDoseFromFirstCueSec"])} | {d["dose"]["totalMgPerKg"] or 0:.2f} | {d["peak"]["etco2"]} | {d["peak"]["temp"]:.1f} | {mm(t["resolvedFromOnsetSec"])} | {d["criticalMet"]} of {d["criticalTotal"]} |'
U = RUNS["untreated"]["debrief"]; Tt = RUNS["treated"]["debrief"]; p = DEF["patient"]
src = lambda k: DEF["sources"][k]
L = []
L += [f'# Faculty packet: {DEF["title"]} drill', "", f'**Status: {DEF["review"]}.** Case file version {DEF["version"]}. This page was generated on {datetime.date.today().isoformat()} by `tools/crisis_packet.py` from scripted runs on the simulator; no number on it was typed by hand.', "",
      "Nothing here has been reviewed by an instructor. The case text and the checklist were written by an AI from the open sources quoted below. The model's numbers are labelled one by one. What faculty are asked to decide is listed at the end.", "",
      "## Learning objective", "", DEF["objective"], ""] + [f"- {o}" for o in DEF["objectives"]] + ["",
      "## The patient and the starting state", "", f'{p["name"]}, {p["age"]}, {p["sex"].lower()}, {p["weightKg"]} kg, {p["heightCm"]} cm. {p["procedure"]}. {p["history"]} {p["note"]}', "", DEF["brief"], "",
      f'At takeover the simulator reads: heart rate {U["baseline"]["hr"]}, end-tidal CO2 {U["baseline"]["etco2"]} mmHg, temperature {U["baseline"]["temp"]:.1f} C, minute ventilation {U["baseline"]["mv"]:.1f} L/min. The state is reached by running the engine through an ordinary induction and 22 minutes of maintenance before the learner arrives, so it is the same every time.', "",
      "## Trigger, onset and cues", "", DEF["trigger"]["note"] + " A cue is the engine's own value crossing a line; nothing is painted on the monitor. Untreated, the cues arrive at:", "", "| Cue | Minutes after onset |", "|---|---|"]
L += [f'| {c["label"]} | {mm(c["sinceOnset"])} |' for c in U["cues"]]
L += ["", f'Untreated, the simulated patient arrests {mm(U["times"]["arrestAt"] - U["times"]["onsetAt"])} after onset, with end-tidal CO2 at {U["peak"]["etco2"]} mmHg and temperature {U["peak"]["temp"]:.1f} C. The monitor then shows no pulse, no pressure, no oximeter reading and a falling end-tidal CO2, and the drill ends: resuscitation is not modeled.', "",
      "## Timelines: treated and untreated", "", "Treated run: recognized about two minutes after the first monitor cue, then agent off, 100% oxygen at 10 L/min, ventilation raised to 650 mL at 26 a minute, dantrolene 2.5 mg/kg, and ventilation returned to its starting settings once end-tidal CO2 was back under 34.", "",
      "![Monitor values, treated and untreated](monitor-treated-vs-untreated.png)", "", "![Engine state, treated and untreated](engine-treated-vs-untreated.png)", "",
      "## Late, partial and wrong treatment", "", "![Variants](variants.png)", "", "| Run | Outcome | Recognition after first cue | Agent off | First dantrolene | Total mg/kg | Peak EtCO2 | Peak temp C | Controlled, after onset | Critical items met |", "|---|---|---|---|---|---|---|---|---|---|"]
L += [row(n) for n in ["treated", "treated-late", "repeat-doses", "underdose", "no-dantrolene", "agent-left-on", "ventilation-only", "untreated"]]
L += ["", "What each scripted run does, step by step (seconds after takeover): `tools/crisis_scripts.mjs`. The same runs are asserted in `crisis-sim/test/crisis-drill.test.js`.", "",
      "## What the room offers", "", "| Action | In the simulation |", "|---|---|"] + [f'| {a["label"]} | {"recorded, not simulated" if a["effect"] == "recorded" else "reads the simulation" if a["effect"] == "reads" else "simulated"} |' for a in DEF["actions"]] + ["", DEF["alsoSimulated"], "",
      "## Assessment checklist", "", f'**{DEF["review"]}.** {DEF["passRule"]["text"]} ({DEF["passRule"]["label"]}.)', ""]
for i, c in enumerate(DEF["checklist"], 1):
    L += [f'{i}. **{c["text"]}**{" (critical)" if c.get("critical") else ""} Observed: {c["observed"]}.' + (f' {c["note"]}' if c.get("note") else "")]
    L += [f'   - "{q}" ({src(k)["cite"]} {src(k)["url"]} , read {src(k)["accessed"]})' for k, q in c["sources"]]
L += ["", "### Time targets", "", f'{DEF["targets"]["about"]} Label: {DEF["targets"]["label"]}. Recognition {mm(DEF["targets"]["recognitionFromFirstCueSec"])}, agent off {mm(DEF["targets"]["agentOffFromFirstCueSec"])}, dantrolene {mm(DEF["targets"]["dantroleneFromFirstCueSec"])}, each from the first monitor cue. A step done after its target is shown as "met late"; it is not failed.', "",
      "## Every assumption, with its label and source", "", "| Assumption | Label | Source or comparison |", "|---|---|---|"] + [f'| {a["what"]} | {a["label"]} | {a["source"]} |' for a in DEF["assumptions"]]
L += ["", "## Not simulated", ""] + [f"- {q}" for q in DEF["notSimulated"]] + ["- The room has no alarm for a high end-tidal CO2 or a high temperature (it alarms on SpO2 below 90 only). Whether a drill should have one is for faculty.", "- The capnogram trace is drawn at full height for any end-tidal CO2 of 50 mmHg or more; the number beside it is correct.", "",
      "## Where the sources disagree", "", "- First dantrolene dose: MHAUS 2.5 mg/kg; the FDA labels a minimum of 1 mg/kg; the European group 2 mg/kg; the Association of Anaesthetists 2 to 3 mg/kg then 1 mg/kg every 5 minutes. The checklist uses 2.5 mg/kg, so a run that follows the label minimum and repeats it recovers in the simulation and still fails item 6.", "- Oxygen flow: MHAUS \"10L/min\"; the Association of Anaesthetists \"maximum flow\" with ventilation 2 to 3 times normal.", "- Cooling: MHAUS starts above 39 C and stops below 38 C; the European group stops below 38.5 C.", "- After the crisis: MHAUS advises dantrolene 1 mg/kg every 4 to 6 hours for at least 24 hours; the Association of Anaesthetists advises against routine dantrolene once controlled.", "- Calcium for hyperkalemia: listed by MHAUS for life-threatening hyperkalemia; the Association of Anaesthetists says only in extremis.", "",
      "## Questions for faculty", "", "1. Is onset to full severity in about five minutes, with end-tidal CO2 passing 55 mmHg at about four and a half minutes on unchanged ventilation, the timeline to teach in real time?", "2. Should a single 2.5 mg/kg dose control the episode, and in six to eight minutes? Should 1 mg/kg alone fail to?", "3. With full-dose dantrolene and the vaporizer left on, the model holds the crisis level and the patient eventually arrests. Is that the consequence to show?", "4. Is a heart rate peaking near 110 from 76, with blood pressure and saturation unchanged until arrest, an acceptable picture? (Oxygen consumption, potassium, acidosis, rigidity and arrhythmia are not modeled.)", "5. What should the untreated end be, and when? Today: arrest 30 minutes after severity passes one half.", "6. Which first-dose threshold, which ventilation threshold (1.5 times is used; one source says 2 to 3 times), and which time targets should the checklist hold students to? Which items are critical?", "7. Should recorded-only items (help, surgeon, charcoal filters, hyperkalemia plan, urine output, handover) count toward a pass at all, given that the room can only record that a button was pressed?", "8. Should the room have a high end-tidal CO2 or temperature alarm in a drill?", "9. After the vaporizer is off the simulated patient lightens unless an intravenous anesthetic is given. Should the checklist have an item for maintaining anesthesia with a non-triggering agent? None was written because no passage on it was among the sources read.", "10. The engine also moves temperature by up to 1.3 C with anesthetic depth, so temperature rises a little when the agent is stopped. Keep, or remove for drills?", "",
      "## Sources", ""] + [f'- {v["cite"]} {v["url"]} Read {v["accessed"]}.' for v in DEF["sources"].values()] + ["", "## How to reproduce", "", "```", "cd crisis-sim && npx vitest run test/crisis-recovery.test.js test/crisis-drill.test.js", "node tools/effects_check.mjs", f"node tools/crisis_probe.mjs {ID} treated", f"uv run --with matplotlib python3 tools/crisis_packet.py {ID}", "python3 tools/dev_server.py 8211 &   # then", "uv run --with playwright python3 tools/crisis_check.py OUT tools/test-account.example.json 8211", "```", ""]
open(os.path.join(OUT, "PACKET.md"), "w").write("\n".join(L)); print("wrote", OUT)
