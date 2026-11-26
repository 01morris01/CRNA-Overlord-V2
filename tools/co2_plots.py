"""co2_plots.py: the CO2 worked cases as pictures, for faculty (roadmap S3 / V2). Reproducible: it re-runs the engine first.
     uv run --with matplotlib python3 tools/co2_plots.py [OUT_DIR]      (default OUT_DIR: docs/pilot/co2)

1. Runs tools/engine_probes/probe_b_co2.mjs against THIS checkout (deterministic; the CSVs in tools/engine_probes/co2/ come
   back byte-identical unless the engine changed, so `git diff` after a run shows any change in behavior).
2. Draws one PNG per worked case: the model's PaCO2 (solid) and the EtCO2 the monitor would show (dashed) under each CO2
   rule, with the phases marked; and below it, on its own axis, the alveolar ventilation that drives it.
3. Draws the resting PaCO2 each rule settles at by body size, from tools/engine_probes/out/B_inputs_by_weight.csv.

These are model outputs. They show what the engine computes; they are not clinical data and nothing here validates the model.
No drug is given in any of these runs (ventilator settings and a ventilator-off apnea only)."""
import sys, os, csv, subprocess
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(HERE)
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO, "docs", "pilot", "co2"); os.makedirs(OUT, exist_ok=True)
CO2 = os.path.join(HERE, "engine_probes", "co2")
# categorical slots 1-3 of the dataviz reference palette (validated: CVD adjacent dE >= 9.2); identity is also carried by direct labels
RULES = [("legacy", "legacy rule (engine default)", "#2a78d6"), ("stores", "stores rule (the 3D room's choice)", "#eb6834"), ("storesIBWdeadspace", "stores, dead space on ideal weight (unused switch)", "#1baf7a")]
INK, INK2, GRID, SURF = "#0b0b0b", "#52514e", "#e4e3df", "#fcfcfb"

def read(path):
    """The probe writes the phase name unquoted (it may hold commas): rebuild each row from both ends."""
    with open(path) as f: lines = f.read().strip().split("\n")
    head = lines[0].split(","); n_after = len(head) - 2; rows = []
    for ln in lines[1:]:
        parts = ln.split(","); t = float(parts[0]); nums = parts[-n_after:]; phase = ",".join(parts[1:len(parts) - n_after])
        row = {"t": t, "phase": phase}
        for k, v in zip(head[2:], nums):
            try: row[k] = float(v)
            except ValueError: row[k] = None
        rows.append(row)
    return rows

def style(ax):
    ax.set_facecolor(SURF); ax.grid(True, color=GRID, linewidth=0.8); ax.set_axisbelow(True)
    for s in ("top", "right"): ax.spines[s].set_visible(False)
    for s in ("left", "bottom"): ax.spines[s].set_color(INK2)
    ax.tick_params(colors=INK2, labelsize=9)

def case_plot(name, title, fname):
    rows = read(os.path.join(CO2, name)); t = [r["t"] / 60 for r in rows]
    rules = [x for x in RULES if f"paco2_{x[0]}" in rows[0]]
    fig, (a, b) = plt.subplots(2, 1, figsize=(10, 7.6), sharex=True, gridspec_kw={"height_ratios": [2.2, 1]}, facecolor=SURF)
    style(a); style(b)
    for key, label, col in rules:
        p = [r[f"paco2_{key}"] for r in rows]; e = [r[f"etco2_{key}"] for r in rows]; va = [r[f"va_{key}"] for r in rows]
        a.plot(t, p, color=col, linewidth=2, label=f"PaCO2, {label}"); a.plot(t, e, color=col, linewidth=1.4, linestyle=(0, (4, 3)), label=f"EtCO2 (= PaCO2 - 3), {label}")
        a.annotate(f"{p[-1]:.0f}", (t[-1], p[-1]), xytext=(4, 0), textcoords="offset points", color=INK, fontsize=9, va="center")
        b.plot(t, va, color=col, linewidth=2, label=label)
    # phases
    edges, last = [], None
    for r in rows:
        if r["phase"] != last and r["phase"] != "start": edges.append((r["t"] / 60, r["phase"])); last = r["phase"]
    for i, (x, ph) in enumerate(edges):
        for ax in (a, b): ax.axvline(x if i else 0, color=INK2, linewidth=0.8, linestyle=":")
        a.text((x if i else 0) + 0.3, 0.98 - 0.07 * (i % 3), ph, transform=a.get_xaxis_transform(), fontsize=8, color=INK2, va="top")
    a.set_ylabel("mmHg", color=INK2); b.set_ylabel("alveolar ventilation, L/min", color=INK2); b.set_xlabel("minutes (model time)", color=INK2)
    a.set_title(title, color=INK, fontsize=12, loc="left"); b.legend(*a.get_legend_handles_labels(), fontsize=8, frameon=False, loc="upper center", bbox_to_anchor=(0.5, -0.32), ncol=2, labelcolor=INK)
    b.text(0.995, 0.92, "as the patient model reports it (probe column va); lines coincide. While BREATHING, the legacy CO2 step\nassumes a 400 mL tidal volume, so the ventilation it uses is lower than drawn here (docs/pilot/ENGINE.md B.1)", transform=b.transAxes, ha="right", va="top", fontsize=7.5, color=INK2)
    fig.text(0.01, 0.005, "Model output from the crisis-sim engine (tools/co2_plots.py). Not clinical data; the CO2 rules await faculty review (docs/pilot/CO2.md).", fontsize=7.5, color=INK2)
    fig.tight_layout(rect=(0, 0.11, 1, 1)); path = os.path.join(OUT, fname); fig.savefig(path, dpi=130); plt.close(fig); return path

def by_weight(fname):
    with open(os.path.join(HERE, "engine_probes", "out", "B_inputs_by_weight.csv")) as f: lines = f.read().strip().split("\n")
    head = lines[0].split(","); rows = []
    for ln in lines[1:]:      # the first column (who) may hold commas and is written unquoted: rebuild from the end
        parts = ln.split(","); k = len(head) - 1; rows.append({"who": ",".join(parts[:len(parts) - k]), **dict(zip(head[1:], parts[-k:]))})
    rows = [r for r in rows if float(r["kg"]) >= 40]      # adults only: patients under 18 y or 20 kg are never offered as live cases (the probe's child rows stay in its CSV)
    who = [r["who"] for r in rows]; x = range(len(rows))
    series = [("rest PaCO2 ss (legacy)", "awake at rest, legacy (400 mL tidal volume assumed)", "#2a78d6"), ("rest PaCO2 ss (stores)", "awake at rest, stores (own tidal volume)", "#eb6834"), ("PaCO2 ss at 500x12", "ventilator 500 mL x 12 (0.863 x VCO2 / VA, limit 150; legacy's own limit is 130)", "#1baf7a")]
    fig, ax = plt.subplots(figsize=(10, 4.6), facecolor=SURF); style(ax); w = 0.26
    for i, (k, label, col) in enumerate(series):
        vals = [float(r[k]) for r in rows]; xs = [j + (i - 1) * (w + 0.02) for j in x]
        ax.bar(xs, vals, width=w, color=col, label=label)
        for xx, v in zip(xs, vals): ax.text(xx, v + 1.5, f"{v:.0f}", ha="center", fontsize=7.5, color=INK)
    ax.set_xticks(list(x)); ax.set_xticklabels(who, fontsize=8.5, color=INK2); ax.set_ylabel("steady-state PaCO2, mmHg (model limits 10 to 150)", color=INK2)
    ax.set_title("Where each rule settles, by body size (the engine's own formulas)", color=INK, fontsize=12, loc="left"); ax.legend(fontsize=8, frameon=False, labelcolor=INK)
    fig.text(0.01, 0.005, "Production, dead space and own tidal volume scale with total body weight; a fixed ventilator setting does not. Model output, not clinical data.", fontsize=7.5, color=INK2)
    fig.tight_layout(rect=(0, 0.03, 1, 1)); path = os.path.join(OUT, fname); fig.savefig(path, dpi=130); plt.close(fig); return path

if __name__ == "__main__":
    r = subprocess.run(["node", os.path.join(HERE, "engine_probes", "probe_b_co2.mjs")], cwd=REPO, env={**os.environ, "OVERLORD_REPO": REPO}, capture_output=True, text=True)
    if r.returncode: print(r.stderr[-2000:]); sys.exit(1)
    made = [case_plot("case1_normal_adult_70kg.csv", "Case 1. 70 kg adult: awake on room air 10 min, then tube and ventilator 500 x 12", "co2_case1_70kg.png"),
            case_plot("case2_obese_adult_139kg.csv", "Case 2. 139.4 kg adult: awake 10 min, then tube and ventilator 560 x 12", "co2_case2_139kg.png"),
            case_plot("case3_hypoventilated_70kg.csv", "Case 3. 70 kg adult on the ventilator: under-ventilated, 3 min apnea, normal, hyperventilated", "co2_case3_70kg_ventilation_changes.png"),
            by_weight("co2_steady_state_by_weight.png")]
    print("\n".join(made))
