## 1. Gates at the limit
| weightKg | classic console form (ui/liveSimModel.js parsePatientConfig) | SimRunner.applyConfig (engine) | SimRunner.loadRubricScenario (what the 3D room calls) |
|---|---|---|---|
| 19.9 | REFUSED: weightKg must be between 20 and 300 | runs (weight 19.9 kg, no error) | loads and runs |
| 20 | accepted | runs (weight 20 kg, no error) | loads and runs |
| 20.1 | accepted | runs (weight 20.1 kg, no error) | loads and runs |

## 2. world/js/cases.js createCase: decided by the engineSupported flag in data/mock-or-day/index.json
| entry | weightKg | flag | result |
|---|---|---|---|
| p01 as shipped (4 y) | 17 | false | REFUSED: weight 17.0 kg is below the engine's validated 20 kg floor |
| p13 as shipped (5 wk) | 3.9 | false | REFUSED: weight 3.9 kg is below the engine's validated 20 kg floor; height 53 cm is below the 100 cm floor; age 5 wk is below the 1 year floor |
| p26 as shipped (7 y, runnable today) | 22.4 | true | case starts: 22.4 kg, HR 124, spont RR 24, spont TV 157 mL |
| p50 as shipped (9 y, runnable today) | 26 | true | case starts: 26 kg, HR 104, spont RR 22, spont TV 182 mL |
| p01 with ONLY the flag flipped to true (probe copy, not saved) | 17 | true | case starts: 17 kg, HR 118, spont RR 26, spont TV 119 mL |
| p13 (3.9 kg) with ONLY the flag flipped to true (probe copy, not saved) | 3.9 | true | case starts: 3.9 kg, HR 158, spont RR 44, spont TV 27 mL |
| p26 with weight edited to 19.9 kg, flag left true (probe copy) | 19.9 | true | case starts: 19.9 kg, HR 124, spont RR 24, spont TV 139 mL |

## 2b. Every patient under 18 on the schedule
| id | age | kg | cm | baselineRR | engineSupported | anesthesia | runs in 3D OR today | note |
|---|---|---|---|---|---|---|---|---|
| p01 | 4 y | 17 | 102 | 26 | false | General | no | weight 17.0 kg is below the engine's validated 20 kg floor |
| p26 | 7 y | 22.4 | 121 | 24 | true | General, nasotracheal intubation | YES |  |
| p13 | 5 wk | 3.9 | 53 | 44 | false | General | no | weight 3.9 kg is below the engine's validated 20 kg floor; height 53 cm is below the 100 cm floor; age 5 wk is below the 1 year floor |
| p37 | 18 mo | 11.2 | 81 | 26 | false | General, mask (no IV anticipated) | no | weight 11.2 kg is below the engine's validated 20 kg floor; height 81 cm is below the 100 cm floor |
| p45 | 15 y | 52 | 162 | 16 | true | General, TIVA for neuromonitoring | YES |  |
| p50 | 9 y | 26 | 123 | 22 | true | General | YES |  |

## 3. Size-dependent quantities (engine formulas, as run)
| patient | VO2 mL/min (per kg) | VCO2 (per kg) | FRC L (mL/kg) | dead space mL (mL/kg) | spont TV mL | rest MV L/min | VD/VT | Eleveld V1 L / CL L/min | Minto LBM kg / flag outsideFittedRange | rest PaCO2 at 30 min (stores) | rest SpO2 room air |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 3.9 kg (p13) | 23 (6) | 15 (3.8) | 0.15 (38) | 60 (15.4) | 27 | 1.2 | 2.2 | 0.97 / 0.13 | 3.6 / true | 49.2 | 1 |
| 11.2 kg (p37) | 67 (6) | 31 (2.8) | 0.15 (13) | 60 (5.4) | 78 | 2.04 | 0.77 | 2.32 / 0.45 | 9.9 / true | 45 | 83 |
| 17 kg (p01) | 102 (6) | 48 (2.8) | 0.56 (33) | 60 (3.5) | 119 | 3.09 | 0.5 | 3.12 / 0.61 | 15.1 / true | 32.2 | 98 |
| 19.9 kg | 119 (6) | 56 (2.8) | 0.95 (48) | 60 (3) | 139 | 3.06 | 0.43 | 3.46 / 0.69 | 18.1 / true | 32.1 | 98 |
| 20 kg | 120 (6) | 56 (2.8) | 0.95 (47) | 60 (3) | 140 | 3.08 | 0.43 | 3.47 / 0.69 | 18.1 / true | 32 | 98 |
| 20.1 kg | 121 (6) | 56 (2.8) | 0.95 (47) | 60 (3) | 141 | 3.1 | 0.43 | 3.48 / 0.69 | 18.2 / true | 31.8 | 98 |
| 22.4 kg (p26) | 134 (6) | 63 (2.8) | 1.13 (50) | 60 (2.7) | 157 | 3.76 | 0.38 | 3.72 / 0.75 | 20.3 / true | 27.4 | 98 |
| 26 kg (p50) | 156 (6) | 73 (2.8) | 1.19 (46) | 60 (2.3) | 182 | 4 | 0.33 | 4.05 / 0.83 | 22.9 / true | 26.7 | 98 |
| 70 kg adult | 245 (3.5) | 196 (2.8) | 2.6 (37) | 154 (2.2) | 490 | 6.86 | 0.31 | 6.28 / 1.57 | 55.3 / false | 36.2 | 97 |

## 4. Same sequence at each size
| patient | propofol Ce at 2 min | min BIS | TOF ratio at 2 min | room-air sec to SpO2<90 after drugs | SpO2 at 2 min | ventilator | set TV mL/kg | Ppeak | EtCO2 after 10 min | SpO2 after 10 min |
|---|---|---|---|---|---|---|---|---|---|---|
| 3.9 kg (p13) | 1.9 | 64 | 0.02 | 1 | 1 | scenario default 500 x 12 | 128.2 | 15 | 13 | 100 |
| 3.9 kg (p13) | 1.9 | 64 | 0.02 | 1 | 1 | 7 mL/kg x baseline RR | 6.9 | 6 | 42 | 1 |
| 11.2 kg (p37) | 1.91 | 64 | 0.02 | 1 | 1 | scenario default 500 x 12 | 44.6 | 15 | 15 | 100 |
| 11.2 kg (p37) | 1.91 | 64 | 0.02 | 1 | 1 | 7 mL/kg x baseline RR | 7 | 7 | 41 | 100 |
| 17 kg (p01) | 2.04 | 61 | 0.02 | 61 | 1 | scenario default 500 x 12 | 29.4 | 15 | 16 | 100 |
| 17 kg (p01) | 2.04 | 61 | 0.02 | 61 | 1 | 7 mL/kg x baseline RR | 7 | 7 | 35 | 100 |
| 19.9 kg | 2.1 | 60 | 0.02 | 70 | 1 | scenario default 500 x 12 | 25.1 | 15 | 17 | 100 |
| 19.9 kg | 2.1 | 60 | 0.02 | 70 | 1 | 7 mL/kg x baseline RR | 7 | 8 | 35 | 100 |
| 20 kg | 2.1 | 60 | 0.02 | 70 | 1 | scenario default 500 x 12 | 25 | 15 | 17 | 100 |
| 20 kg | 2.1 | 60 | 0.02 | 70 | 1 | 7 mL/kg x baseline RR | 7 | 8 | 34 | 100 |
| 20.1 kg | 2.11 | 60 | 0.02 | 70 | 1 | scenario default 500 x 12 | 24.9 | 15 | 17 | 100 |
| 20.1 kg | 2.11 | 60 | 0.02 | 70 | 1 | 7 mL/kg x baseline RR | 7 | 8 | 34 | 100 |
| 22.4 kg (p26) | 2.15 | 59 | 0.02 | 74 | 1 | scenario default 500 x 12 | 22.3 | 15 | 18 | 100 |
| 22.4 kg (p26) | 2.15 | 59 | 0.02 | 74 | 1 | 7 mL/kg x baseline RR | 7 | 8 | 31 | 100 |
| 26 kg (p50) | 2.22 | 58 | 0.02 | 73 | 1 | scenario default 500 x 12 | 19.2 | 15 | 19 | 100 |
| 26 kg (p50) | 2.22 | 58 | 0.02 | 73 | 1 | 7 mL/kg x baseline RR | 7 | 9 | 31 | 100 |
| 70 kg adult | 3.18 | 37 | 0.02 | 75 | 4 | scenario default 500 x 12 | 7.1 | 15 | 40 | 100 |
| 70 kg adult | 3.18 | 37 | 0.02 | 75 | 4 | 7 mL/kg x baseline RR | 7 | 15 | 37 | 100 |

## 5. Fixed adult thresholds applied to every size
| patient | rest spont MV L/min | emergence '+spontok' needs RR>=8, TV>=5 mL/kg, MV>=4 L/min | hand ventilation counted only at MV >= 4 L/min (scenario minimumPpvMinuteVentilation) |
|---|---|---|---|
| 3.9 kg (p13) | 1.2 | CANNOT pass at rest (MV < 4) | 1026 mL/kg/min needed |
| 11.2 kg (p37) | 2.04 | CANNOT pass at rest (MV < 4) | 357 mL/kg/min needed |
| 17 kg (p01) | 3.09 | CANNOT pass at rest (MV < 4) | 235 mL/kg/min needed |
| 19.9 kg | 3.06 | CANNOT pass at rest (MV < 4) | 201 mL/kg/min needed |
| 20 kg | 3.08 | CANNOT pass at rest (MV < 4) | 200 mL/kg/min needed |
| 20.1 kg | 3.1 | CANNOT pass at rest (MV < 4) | 199 mL/kg/min needed |
| 22.4 kg (p26) | 3.76 | CANNOT pass at rest (MV < 4) | 179 mL/kg/min needed |
| 26 kg (p50) | 4 | can pass | 154 mL/kg/min needed |
| 70 kg adult | 6.86 | can pass | 57 mL/kg/min needed |
