patient G. Marsh: 98 kg, CO2 rule stores, O2 flow at start 0 L/min, air 0
| t | what | engine PaCO2 (not in snapshot) | engine EtCO2 | engine capnogramPresent | room gas line (mon.gas) | monitor EtCO2 shown | monitor RR shown | capnogram trace peak (0..1 = etco2/50) | engine SpO2 | monitor SpO2 shown | engine FiO2 | engine EtO2 % | airway | ventMode | vent display MV |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 | case created, nothing connected | 41 | 38 | true | false | -- | -- | 0 | 98 | -- | 0.21 | 21 | mask | 0 | 11.2 |
| 62 | after 60 s untouched | 39.6 | 36.6 | true | false | -- | -- | 0 | 97 | -- | 0.21 | 20 | mask | 0 | 10.7 |
| 72 | monitors on (no mask yet) | 39.4 | 36.4 | true | false | -- | -- | 0 | 97 | 97 | 0.21 | 20 | mask | 0 | 10.8 |
| 102 | mask on, 100% O2 (preox) +30 s | 38.8 | 35.8 | true | true | 36 | 16 | 0.72 | 100 | 100 | 1 | 79 | mask | 0 | 10.9 |
| 252 | preox +180 s | 36.4 | 33.4 | true | true | 33 | 16 | 0.67 | 100 | 100 | 1 | 95 | mask | 0 | 11 |
| 312 | induction drugs +60 s (no ventilation) | 38.3 | 35.3 | true | true | 35 | 8 | 0.71 | 100 | 100 | 1 | 91 | mask | 0 | 1.3 |
| 372 | +120 s (apneic, mask on) | 43.3 | 40.3 | false | true | -- | -- | 0 | 100 | 100 | 1 | 77 | mask | 0 | 0.1 |
| 392 | laryngoscopy (blade in) +20 s | 44.9 | 41.9 | false | true | -- | -- | 0 | 100 | 100 | 1 | 72 | mask | 0 | 0 |
| 412 | attempt over +20 s | 46.6 | 43.6 | false | false | -- | -- | 0 | 100 | 100 | 1 | 67 | intubated | 0 | 0 |
| 442 | tube in, circuit NOT connected, still manual +30 s | 49 | 46 | false | false | -- | -- | 0 | 100 | 100 | 1 | 60 | intubated | 0 | 0 |
| 502 | circuit connected, VCV +60 s | 50.7 | 47.7 | true | true | 48 | 12 | 0.95 | 100 | 100 | 1 | 81 | intubated | 1 | 6 |
| 802 | sevo 2 % +300 s | 56.3 | 53.3 | true | true | 53 | 12 | 1 | 100 | 100 | 1 | 92 | intubated | 1 | 5.9 |
| 1102 | rate 6 for 5 min (hypoventilated) | 69.8 | 66.8 | true | true | 67 | 6 | 1 | 100 | 100 | 1 | 71 | intubated | 1 | 3 |
| 1402 | rate 12 for 5 min | 69.7 | 66.7 | true | true | 67 | 12 | 1 | 100 | 100 | 1 | 92 | intubated | 1 | 6.1 |

debrief keys: patient, kind, co2, minutes, induction, emergence, drugs, sites, attempts, extubation, log, said, lowestSpo2
debrief carbon dioxide content: co2 = "stores" | lowestSpo2 = 97 | any CO2 value field: co2
debrief log entries mentioning CO2: none
