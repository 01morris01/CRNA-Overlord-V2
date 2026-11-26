# CRNA Overlord pilot: what is done and what is left

Updated 26 November 2026, evening. Branch `pilot/integration` (local only; nothing is pushed, `main` is untouched, public access is off).
The full tracked list is [ROADMAP.md](ROADMAP.md) (58 rows; regenerate with `python3 docs/pilot/roadmap.py`). This page is the short version.

Words used here: **built** = it runs on the Mac. **Visual** = the owner's judgement. **Faculty** = independent clinical review. Nothing below has been reviewed by faculty.

---

## 1. Owner review of 26 November (newest; reopens the cast and the spinal)

The owner's words, recorded as defects:

| # | What the owner saw | Roadmap row | What has to happen |
|---|---|---|---|
| 1 | **Only the MetaHuman older man (Walter) is at the level of detail wanted.** Every other figure is below it | C1 | Each cast member is brought to Walter's level, one at a time, shown in matched stills beside Walter |
| 2 | The student (SRNA) characters' **arms twitch** | C3 | Find the cause in the motion retarget (likely candidates: no twist bones, joint flips between frames, the 64-bone mapping) and fix it there, not by smoothing over it |
| 3 | The **woman's scrub top is not correct** | C3, C7 | Rebuild against a real women's scrub top and show it beside a reference photo |
| 4 | The **African American OB patient's arms are not correct** | S4 | Fix the arms; re-capture the labor room |
| 5 | The **spinal gown is not correct**. A hospital gown has visible seams and two ties at the top of the back. For a spinal they are untied and the back is open | S4 | Rebuild the gown with seams, a back opening, two neck ties, a tied and an untied state, and the back open for the block |
| 6 | **A spinal comes in a kit**, and the owner is not sure the steps are correct | S4 | Rewrite the set-up around opening the kit. Faculty confirm the full sequence before students see it (section 5) |

Round 6 garments and motion are therefore **not accepted**, and the roadmap now marks C1, C2, C3, C7 and S4 visual as rejected.

---

## 2. Done and verified (built, with evidence)

**Staging build for review:** http://192.168.1.78:8810/world/ (home Wi-Fi or tailnet).
- Release candidate `pilot-rc/20261126-1414` at commit 55896e6.
- Content set: student-only export, 1,394 files.
- Registration is closed and the demo exam is on.
- 41 of 44 release checks pass. The 3 failures are in the check scripts, not the game; one was fixed and then passed 33/33.

**Review page (private):** https://claude.ai/artifact/LuvE8UTcBBqdxNyCEBdKSw
- 4K stills and motion videos of NR and Natasha.
- Defects, exam results, decisions and the roadmap.

| Area | What is built | Evidence |
|---|---|---|
| **Rights clean-up** | Pilot export is default-deny: only listed student files are served. Existing banks, rubrics and mock charts are kept out of the pilot. Credits for CC BY sources are in the app | Exposure check 28/28 |
| **Accounts and saves** | A second device or tab no longer erases work (records merge). Pre-op work is keyed per student and cleared on sign-out. Saves sync across devices | Two-device 30/30, shared computer 21/21, isolation 15/15 |
| **School progression** | Sim Center → clinicals → practice-exam eligibility → graduate | Progression 109/109 |
| **Practice exam** | Scored on the server, with eligibility checked on the server. Blank, incomplete, abandon and practice rules are in [EXAM-POLICY.md](EXAM-POLICY.md). The demo form has 64 AI-drafted items, labelled not faculty-reviewed | Full sitting on staging 19/19 (API and page) |
| **OR cases** | Whole general anesthetic on the app's engine with live monitors. Hand-pushed syringe now gives the ordered dose | Test suite 1,502/1,502 |
| **First crisis: malignant hyperthermia** | Case, scoring draft, source audit and dose-response surface. Faculty packet in `crisis/` | 24/24 direction checks, 61/61 case checks |
| **Spinal and labor epidural** | Posed body, needle in 3D with layer checkpoints, catheter, 24 bilateral sensory points, varied outcomes, ephedrine tachyphylaxis fix. Details in [REGIONAL.md](REGIONAL.md) | 71/71 on staging (visuals now rejected, section 1) |
| **Hands** | Gloved hands draw up, label and push one syringe | 90/90 ([HANDS.md](HANDS.md)) |
| **Operations** | Staging service on the 3080 (8810), separate from the live 8800 site. Nightly encrypted backup to the Mac, with a byte-identical restore drill. Firewall script. Runbook in [OPS-RUNBOOK.md](OPS-RUNBOOK.md) | |
| **Cast pipeline** | The owner's MetaHumans (NR, Natasha) are exported headless on the 3080 and render in the web build. They are review-only and git-ignored | Visuals rejected (section 1) |

---

## 3. Work left for Claude (no one else needed)

1. **Cast detail to Walter's level.** Do this first: it is the owner's main ask. Use Walter's Unreal project on the 3080 as the reference and compare side by side.
2. **Arm twitch** on the student figures: find the cause and fix it there.
3. **Women's scrub top** rebuilt and compared with a reference photo.
4. **Spinal gown** with seams and two back ties, tied and untied. **OB patient's arms.** Replace the single male stand-in body in the regional rooms with the cast.
5. **Spinal kit sequence:** rewritten as a draft in a faculty packet (section 5), not shown to students until faculty confirm it.
6. **Earlier visible defects still open:**
   - the top stretches with the arms overhead;
   - NR's heel goes through the floor when he kneels;
   - NR's pants bunch when he sits;
   - Natasha's cuff squares and drawstring chevron;
   - feet slide when standing up, and the hands pass through the hip;
   - thighs go through the rail, and the whole stretcher tilts.
7. **Check-script fixes:** update or retire the kit check, and fix the classic-set journey seeding.
8. **CO₂ correction:** expose PaCO₂, put values in the debrief, and give faculty the worked plots (S3, V2).
9. **Phone controls:** the goal line blocks look-drag on phones.

## 4. Things only the owner can do

1. **Device test on the real iPad and phone**, about 10 minutes. Open `http://192.168.1.78:8810/world/device-test.html` on home Wi-Fi. The two account passwords are in `~/Developer/crna-builds/overlord-pilot/ops/owner-device-test-accounts.txt`.
2. **Second copy of the backup key.** Copy `~/.config/overlord-backup/age-key.txt` into your password manager. It is the only copy today.
3. **Public exposure:**
   - take down or protect crna-overlord-v2.vercel.app (it serves banks and answer keys without a login);
   - rotate the API key committed in `scripts/.env.local`;
   - decide whether to make the repo private.
4. **Permission and authorship:** written permission from the program for the rubrics, and who wrote the mock-OR charts.
5. **Sign-ins:**
   - Epic in Unreal on the 3080, for Mason and the body preset;
   - fab.com My Library (about 3 minutes): listing, seller and licence for `mhc_nr.mhpkg`, `bodyshapeaof4.mhpkg` and `fbx_file.zip`; for NR, whether the face came from photographs of a real person. The other 8 packages are already identified (Fab Standard, $0);
   - Adobe/Mixamo: not needed (no Mixamo file is used);
   - decide whether to send the drafted Epic inquiry about MetaHuman/Fab content in a browser (`licences2/REPORT.md`);
   - ask Epic in writing about MetaHuman content delivered as GLB.
6. **Approve or change the crest.**
7. **Other checks and decisions:**
   - ElevenLabs sign-in (about 2 minutes): which plan was in force on 11 Nov 2026, when the narration was made (a paid plan covers distribution);
   - decide whether the pilot includes the AI interview and Booth features, which need server keys;
   - decide whether to open access from outside the house (Funnel). It is off and stays off until you say so.
8. **Optional:** run Verify on UE 5.8 in the Epic launcher. A startup test rewrote 92 engine files on the 3080; all were restored and checked byte for byte.
9. **Approve the move to `main` and any public release.** Nothing goes there without you.

## 5. Decisions for faculty

- **Spinal sequence (new).** Below are the steps students do today, followed by a kit-based draft. The draft comes from general practice and is not sourced, so faculty must confirm or correct each step.
  - **Today, in `world/js/neuraxial_case.js` and `world/data/neuraxial.js`:**
    1. Meet the patient
    2. Position
    3. Landmarks
    4. Sterile set-up: cap and mask with hand hygiene; sterile gloves; skin antiseptic left to dry; sterile drape; drugs drawn up on the tray
    5. Local anesthetic
    6. Needle, naming the layers
    7. Drug and dose
    8. Care of the block
    9. Debrief
  - **Draft for faculty, not yet built:**
    1. Consent, time-out and monitors
    2. Position, with the gown untied and the back open
    3. Landmarks
    4. Cap, mask and hand hygiene
    5. Open the spinal kit, keeping it sterile
    6. Sterile gloves
    7. Antiseptic from the kit, allowed to dry
    8. Fenestrated drape
    9. Draw up and check the kit's local anesthetic and the intrathecal drug
    10. Skin wheal
    11. Introducer
    12. Spinal needle until free flow of CSF
    13. Inject
    14. Remove the needle and dress the site
    15. Reposition and assess the block

    Faculty should also say what the kit contains at your sites, and which steps are scored.
- **Neuraxial model assumptions** ([REGIONAL.md](REGIONAL.md), `faculty/`), including the ephedrine tachyphylaxis constants, which are an engineering assumption.
- **Malignant hyperthermia** scoring and criticality options (`crisis/`).
- **Practice-exam game rules** ([EXAM-POLICY.md](EXAM-POLICY.md)) and review of the 64 demo items. These are game rules, not NBCRNA rules.
- **Under 20 kg and under 18 years:** whether the guard lines are right.
- **Airway interior:** the geometry questions in AIRWAY.md (on `pilot/airway`). Laryngoscopy views wait on faculty and an anatomical reference.

## 6. Blocked

- **Sedation with spontaneous breathing (S2).** An automated safeguard stops this work at the boundary recorded in [SEDATION-BLOCKER.md](SEDATION-BLOCKER.md). It is not retried or routed around through another model or session. Permitted work around it (exposing and explaining existing model outputs) continues.
- **Mixamo clips:** need the owner's Adobe sign-in (CMU motion capture is the stand-in).
- **Second MetaHuman identity and body preset:** need the owner's Epic sign-in.

## 7. Where things are

- **Branches:**
  - `pilot/integration` is the merge target;
  - `pilot/mh-cast`, `pilot/animation`, `pilot/airway` and `pilot/char-compare` are review-only and not merged.

  Worktrees are in `~/Developer/omni-wt/overlord-next-pilot-*`.
- **Private evidence:** `~/Developer/crna-builds/overlord-pilot/` holds the release-candidate report (`ops/RC-REPORT-latest.md`), the ops report, the review-page assets (`review-page/v3/`) and the 4K originals.
- **The live site:** 3080 port 8800 at 39ea409, with its data in `C:\overlord-data`. It has not been touched.
