# Licence findings: MetaHuman, Fab and CLO assets in this project

Read 8 December 2026. **This is a summary of terms as far as they could be read, not legal advice.** Nothing here was downloaded; no account was opened and no terms were accepted. The project is a three.js WebGL browser game (not Unreal Engine), served to students from the owner's own server, with a PUBLIC GitHub repository. A web game necessarily sends its GLB files to every student's browser.

Quotes are short extracts. "Verified" means the page text was fetched on 8 Dec 2026; "not verified" means the primary text could not be read and only secondary reports exist.

## 1. What could and could not be read

| Source | Result |
|---|---|
| MetaHuman licence page, https://www.metahuman.com/license | **Not verified.** The page redirects to an Epic sign-in; I did not sign in. Only secondary reports (below). |
| Unreal Engine EULA, https://www.unrealengine.com/en-US/eula/unreal | **Not verified.** HTTP 403 to automated fetch. |
| Fab EULA (Epic content licence), https://www.unrealengine.com/en-US/eula/content | **Not verified.** HTTP 403. |
| Fab summary page, https://www.fab.com/eula (titled "Fab Standard License") | **Verified**, but it is a summary: it has no section numbers or date and refers to a "full text of the Fab EULA" that it does not contain. |
| CLO terms, https://www.clo3d.com/en/terms-of-service | **Not verified.** 404. No CLO text read at all; only a search summary of third-party pages. |

## 2. MetaHuman characters (the owner's free Fab .mhpkg files)

**What the secondary sources say (not verified against the primary text):**
- CG Channel, June 2025 (https://www.cgchannel.com/2025/06/you-can-now-sell-metahumans-or-use-them-in-unity-or-godot/): the headline says MetaHumans can be used in Unity or Godot. I could not fetch the article body (403).
- A search summary of the live MetaHuman FAQ reports that use outside Unreal is answered "Yes" and that the Unreal Engine EULA now allows use across engines, with a revenue threshold above which an Unreal seat licence is needed. Not verified.
- Older wording, quoted on the Epic forum (https://forums.unrealengine.com/t/clarity-required-on-the-faq-on-metahuman/834122): "you must render MetaHumans with Unreal Engine". That forum thread concluded glTF for a web page was outside the licence under the old text. These are community opinions, not Epic.
- A third-party summary cites an Epic content-licence addendum saying acquired MetaHuman content "may only be used and shared as UE-Only Content". Not verified, and it conflicts with the point above.

**For each use (all labelled: primary text NOT read, so no clause can be cited):**

| Use | Finding |
|---|---|
| (a) Rendering in three.js | **Unresolved.** Secondary sources conflict (older text forbids non-Unreal rendering; 2025 reports allow other engines). Cannot be decided without the current primary text. |
| (b) Sending model files to students' browsers | **Unresolved.** If other engines are allowed, this is a runtime distribution in a product; whether raw GLBs extractable by any student count as redistributing the "content" (usually barred in standalone form) is exactly the open question. |
| (c) Committing to the public repository | **Not permitted on any reading found.** Fab content is generally not open-licensed (see section 3); the Fab summary allows sharing only with collaborators via a private repository. |
| (d) Review-only internal use | Probably within "use the content in your project", but the MetaHuman-specific terms were not read. The brief's rule (review-only, licence pending) stands. |

## 3. Fab content (Standard License), verified summary page https://www.fab.com/eula

- Engines: "usage is not limited to Unreal Engine". Also "Use the assets with any compatible tools".
- Tiers: "Both pricing tiers (Personal and Professional) grant you the same scope of rights."
- Sharing: "Share the asset (directly, via a private repository or in the Project)", with "your collaborators that are working on the Project with you".
- Redistribution: "Resell or redistribute the asset for free on a standalone basis" is listed among the things you may not do.
- Embedding: "Commercially distribute your Projects with the Fab assets incorporated into it."

| Use | Finding |
|---|---|
| (a) three.js | Permitted by the summary text. A listing can carry its own tier or a content-specific addendum; the owner's listings were not examined. |
| (b) Files to browsers | Allowed only to the extent a game "with the Fab assets incorporated" is the distribution. Whether the Standard License treats the GLB a student can save as "standalone" redistribution is **not answered by the summary** (full EULA not read). |
| (c) Public repository | **Appears not permitted.** The only repository wording is "a private repository", and sharing is limited to collaborators. A public repo reaches everyone. |
| (d) Review-only | Permitted as use in a project by the owner and collaborators. |

## 4. CLO garments (not verified)

No CLO terms text was read (404). Search results only say that: a CLO guide limits the Individual tier to one-person businesses; a commercial licence is reported to permit exported garments in games; sample garments and imported assets carry their own terms; trials are for evaluation. An old CLO forum post said some content was "for use with CLO3D only". **Nothing can be cited as a clause.**
Needed: the licence tier the owner holds, the EULA's wording on exported OBJ/FBX/GLB files, and the terms of any sample or store garment used as a base.

## 5. Repository credit records (checked in this worktree)

- `assets/LICENSES.md` row for `people/staff/surgeon.glb`, `scrub.glb`, `circulator.glb`: Microsoft Rocketbox `Medical_Male_05`, `Medical_Male_04`, `Medical_Female_01`, MIT, licence text in `assets/characters/LICENSE-Microsoft-Rocketbox.txt`, with the added gown, gloves, cap and mask noted. This matches `tools/people/staff/build_or_team.py` (same three source names) and the material names inside the three GLBs. **Correct.**
- `data/world/credits.json` listed Rocketbox as used in "Player characters, animation clips, stand-in patient" only; the OR team figures were missing. **Fixed in this commit** (usedIn now names them). `node tools/credits_check.mjs`: 163 of 163 pass before and after.
- `models/hands/hands_gloved.glb` and `arms_gloved.glb` (XR hands and arms): MakeHuman base via MPFB 2, CC0, both recorded in LICENSES.md and credits.json. CC0 per the MakeHuman licence page as recorded on 23 Nov 2026; not re-fetched today.
- No MetaHuman, Fab or CLO file is in the repository (the staff GLBs are the only people added since the XR base). The Rocketbox MIT terms themselves were not re-fetched today; the licence file is in the repo.

## 6. Unresolved questions

1. What do the current MetaHuman licence and Unreal Engine EULA say, word for word, about rendering MetaHuman content in a non-Unreal engine? (Needs someone signed in to read https://www.metahuman.com/license.)
2. Does either text allow a MetaHuman-derived GLB to be delivered to end users' browsers, where students can save it?
3. Does the Fab content licence for the owner's specific listings bar redistribution of the raw files in that form?
4. For CLO: which licence tier, and what does it say about exported garment files?

## 7. Recommended owner decision

- **Option A (recommended): keep all MetaHuman, Fab and CLO assets out of the repository and the served build until questions 1 to 4 are answered in writing from the primary text.** Continue with the current MakeHuman (CC0) and Rocketbox (MIT) bodies, which are already clean for all four uses. Cost: the detail bar of the MetaHuman cast is not met in the shipped game.
- **Option B:** the owner reads the licence pages signed in (a few minutes) and pastes the clauses; I then redo sections 2 to 4 with exact clauses. If other engines are allowed and the browser delivery is allowed, use them only in a private build, never in the public repository.
- **Option C:** ask Epic and CLO support in writing about the browser-delivery case and keep the reply with this file.
