# CRNA Overlord pilot: what is done and what is left

Updated 29 November 2026. Branch `pilot/integration` (local only; nothing is pushed, `main` is untouched, public access is off).
**The plan to production is [PRODUCTION-ROADMAP.md](PRODUCTION-ROADMAP.md)** (written 28 November after the owner rejected the phone test: phases 0-8, the definition of production, device budgets, owner decisions). The detailed tracked list is [ROADMAP.md](ROADMAP.md) (58 rows; regenerate with `python3 docs/pilot/roadmap.py`). This page is the short version.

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

## 2. Since the owner's review (27 November): built, not accepted

Evidence for each row is in the private task list (`~/Developer/crna-builds/overlord-pilot/TASKS.md`) and on the review page. Every visual result below is **unaccepted**; every clinical item is **unreviewed by faculty**.

| Owner's point | What was done | What is still wrong |
|---|---|---|
| Cast to Walter's level | Natasha matched beside Walter at 3840x2160 in the game renderer (same light, camera, pose). Duplicate hair removed; rendered detail 0.98 -> 1.24 (Walter 2.18) | Skin flatter and brighter than Walter's, orange nostrils, painted hairline. Her source maps are 4K against Walter's 8K (needs the owner's Epic sign-in) |
| Arm twitch | Three causes found in the retarget and fixed there (check 9/22 -> 22/22). Foot slide 8-20 cm -> 2.3-4.0 cm. StandUp hands clear the hips | NR's arm hangs beside the thigh in SitDown; fingertips into the pants in turns; no overhead or kneel clip yet |
| Women's scrub top | Rebuilt from her body (V-neck, set-in sleeves, pocket, vents); cuff squares and drawstring fixed | Centre-front fold, hem flare, pocket on the bust slope, side-panel stretch overhead |
| OB patient's arms | Forearms rest on the thighs; lateral pose with hips and knees drawn up. 2 Dec (`pilot/p1f-labor`, local): the labor room now poses a generated figure of its own patient, a woman with a pregnancy shape in a gown cut for her, the same body before, during and after the block | A MakeHuman stand-in, far below Walter. Not seen by the owner. Belly shape and positioning are engineering assumptions that need faculty review. See REGIONAL.md, round 4 |
| Spinal gown | Seams, two neck ties, tied (back covered nape to seat) and open (lumbar bare, ties loose) | Neckline wide off the shoulders, cloth curtain to the shin, hands through the cloth at the hips, stitch strips floating, no waist tie |
| Spinal kit | Faculty packet `faculty/spinal-kit-sequence.md`: 15 steps typed kit-specific / institutional / general, with sources, interaction, record, proposed scoring and uncertainty. The draft is served only to named reviewer accounts | **Unreviewed by faculty.** Students still do the current sequence (section 5) |

Engineering since then: the three release-check failures resolved (two test races and a fixture; one app defect on phones); phone look-drag fixed (emulated only); PaCO2 exposed in the snapshot and debrief with no physiology changed; gated asset route behind a flag; secret check in every release run.

**Staging and the release candidate:** http://192.168.1.78:8810/world/ (home Wi-Fi or tailnet). The current candidate is `pilot-rc/20261129-0003` (commit b6244f8, option 1: the clinical core on a phone, see PRODUCTION-ROADMAP.md Phase 1): 50 of 50 checks ok, emulated devices only, no physical-device result, no visual acceptance, no faculty review. Every check result is in the RC report (`ops/rc/20261129-0003/RC-REPORT.md`). Registration is closed and the demo exam is on.

**Review page (private):** https://claude.ai/artifact/LuvE8UTcBBqdxNyCEBdKSw

## 3. Work left for Claude

1. Natasha's skin shading and hair; then the next cast member, one at a time beside Walter.
2. The gown defects listed above, and a female body for the regional rooms.
3. The remaining motion defects; arms-overhead and kneel clips (needs the owner's OK to download CMU 14_20 and 23_03).
4. The remaining scrub-top defects; NR's heel at the shoe collar and the seated trousers.
5. The stretcher: the tilted top separates from the column caps, and the rail moves as one block.

## 4. Things only the owner can do

1. **Vercel:** turn on Deployment Protection for production on `crna-overlord-v2`, or delete the project (it still serves banks and answer keys without a login).
2. **AI Gateway:** check the key list and usage; delete any key from about 4 April. The committed key is rejected today, which does not prove it was revoked.
3. **GitHub:** make the repository private, or decide on a history rewrite or a new clean repository.
4. **Two short sign-ins:** Fab My Library (listing and licence for `mhc_nr.mhpkg`, `bodyshapeaof4.mhpkg`, `fbx_file.zip`; whether NR's face came from photographs of a real person) and ElevenLabs (plan in force on 11 Nov).
5. **Epic:** decide whether to send the drafted inquiry about MetaHuman content in a browser; optionally sign in to Epic in Unreal on the 3080 for Natasha's 8K source.
6. **Device test** on the real iPad and phone: `http://192.168.1.78:8810/world/device-test.html` (passwords in `ops/owner-device-test-accounts.txt`).
7. **Second copy of the backup key** `~/.config/overlord-backup/age-key.txt` in your password manager.
8. **Decisions:** the crest; the CMU clip download; permission and authorship for the rubrics and mock charts; whether the pilot includes the AI interview and Booth; outside access (off until you say so); moving anything to `main`.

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
