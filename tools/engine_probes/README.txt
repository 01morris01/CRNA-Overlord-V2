Read-only probes of the overlord-next engine (branch overlord/integration at 39ea409), written 2026-11-22.
They import the engine from the repository by path (OVERLORD_REPO overrides ~/Developer/overlord-next) and write only here.

lib.mjs                    shared helpers (runner set-up, one row of engine state, CSV and table writers)
probe_a_spontaneous.mjs    21 spontaneous-breathing scenarios      -> out/A_<n>_<name>.csv, out/A_summary.csv, out/A_report.md
probe_a_dose_sweep.mjs     single boluses, default and experimental -> out/A_dose_sweep.csv, out/A_dose_sweep.md
probe_b_co2.mjs            CO2 inputs by weight, resting offset, worked cases -> ../co2/case*.csv, out/B_*.csv, out/B_report.md
probe_b_world_path.mjs     the 3D room's own case layer (world/js/cases.js) to the monitor -> out/B_world_monitor_path.csv, out/B_world_path.md
probe_d_crises.mjs         32 crisis runs, untreated and treated    -> out/D_<run>.csv, out/D_summary.csv, out/D_report.md
probe_f_weight.mjs         the 20 kg limit and small patients       -> out/F_*.csv, out/F_report.md

Run each with: node <name>.mjs   (the *_report.md files are the captured console output)
All runs are deterministic for the seed, so the numbers reproduce exactly. Nothing here is clinical validation.
