# In-game practice exam: policy

Every rule on this page is a **game rule, owner to confirm**. None comes from an examining body; this is an in-game
practice exam of this app's own questions, not the National Certification Examination, and not affiliated with the NBCRNA.

The rules live in one object, `EXAM_POLICY` in `world/js/exam.js`. The server (`server/exam.mjs`) and the page
(`world/js/exam_ui.js`) both read it, so answer release, attempt recording, the wait and progression follow from the same
place. In a pilot export the server runs the exam; in a plain checkout with no protected folder the page still scores
locally for development and follows the same policy for blanks and review.

## The rules

| Situation | What happens | Answers shown | Recorded as | Wait before the next sitting | Counts for progression |
|---|---|---|---|---|---|
| Hand in, every question answered | Scored by the server | Key, rationale and references for all 24 | A scored sitting, once | 20 hours after a fail; a pass closes the exam | A pass graduates, once |
| Hand in with unanswered questions | Refused until the learner confirms "hand in unfinished" on a separate screen; then scored, each blank wrong | Only for the questions that were answered; a blank shows its stem and options and nothing else, now and in every later review | A scored sitting, with the number left blank | As above | As above |
| Hand in entirely blank (after the same confirmation) | Scored 0 | None | A scored, failed sitting | 20 hours | No |
| Withdraw (the learner chooses to, after a confirmation) | Closed without a score | None | "withdrawn"; not a failed sitting | 20 hours, as if handed in | No |
| Abandoned: left open 72 hours | Closed as withdrawn the next time the account asks about the exam; a hand-in after that is refused | None | "withdrawn" | 20 hours from the moment it was closed (start + 72 h), so it has usually run out | No |
| The form or one of the sitting's questions was revised, or demonstration forms were switched off | Closed without a score | None | "void", with the reason | None | No |
| The same hand-in sent again (reload, second tab, second device) | The recorded result is returned unchanged | As first shown | Nothing new | Unchanged | Nothing new |
| A different hand-in for a sitting already recorded | Refused; the first result is returned with the refusal | As first shown | Nothing new: the first hand-in stands | Unchanged | Nothing new |
| Practice review | Not a sitting | Key, rationale and references for the practice questions | Nothing | None | Never |

Other rules: 24 questions a sitting, drawn by the server and spread evenly over the learning objectives, preferring
questions the account has not been asked; pass mark 75%; one sitting open at a time; not timed.

## Why these defaults

- **Blanks are not shown.** If a blank revealed its answer, handing in an empty sheet would be a way to read 24 answers
  for the price of one wait. With the rule, an empty sheet shows nothing.
- **Withdrawing costs the wait.** Otherwise a learner could start, read the 24 stems, withdraw and start again until the
  pool had been seen. Stems are not answers, but the draw is meant to be unseen.
- **Practice review uses its own questions.** One question per objective (14 of the 64) is set aside on the form
  (`practice` in `data/exam/forms.json`). They are never drawn in a scored sitting, so showing their answers gives nothing
  away about one.
- **Void has no wait.** A sitting closed because the bank changed is not the learner's doing.

## Who decides what

The server decides, from its own state:

- **Who owns a sitting:** the signed-in session. A sitting id from another account, or a made-up one, gets the same
  answer as no sitting at all.
- **Which questions, in which order, under which id:** drawn and issued by the server at `POST /api/exam/start`. Nothing
  the page sends can choose a question; at hand-in only the id and the answers are read.
- **Attempts, the wait, a pass on record, one open sitting:** the server's own record (`OVERLORD_DATA/exam/accounts/`).
- **Whether the form may be offered:** the build's `allowDemoExam` flag and the form's own checks.
- **Eligibility:** worked out again from the *records* in the save the server stores for the account, with the page's own
  rules (`eligibilityFromRecords`): three collection records, three check-offs passed from memory, ten cases taken to
  handover on different patients. The save's own claim to be "eligible" (its milestones and dates) is thrown away first.

All of it is checked again at hand-in.

## What the server cannot vouch for

These are only as trustworthy as the save, which the learner's own browser writes:

| Requirement | Why it is weak | What would harden it |
|---|---|---|
| The three collection records (plexus, airway, regional) | Written by the page when an activity is finished; the server stores them without seeing the activity | The server recording each completion itself, from the answers the page sends for that activity |
| The three check-offs (standard, rapid sequence, emergence, each from memory) | The case runs in the browser's engine; the result, "from memory" and "rubric not opened" are fields in the save | The page sending the case's action log to the server and the server scoring it with the same engine rules (the engine runs in Node) |
| Ten cases at handover | Same: `ended: "handover"` is a field | Same: a server-side record per case, made from a replayed log |
| What the page shows as the learner's stage, scrubs and "graduate" | Read from the save, so a learner can make their own screen say anything | Reading stage and unlocks from the server (its exam record is already authoritative for the pass) |
| That the person at the keyboard is the account holder, and works alone | Nothing checks this | Supervision |

What a forged save cannot do: get a key or a rationale without handing in an answer sheet for a sitting the server
created; choose its questions; sit twice at once; skip the wait; record a second result for a sitting; or put a pass on
the server's record without answering 18 of 24 server-drawn questions correctly.

## Remaining ways to see answers early

- A learner who hands in a fully answered sitting sees those 24 answers (that is the review). The retry prefers questions
  not asked before, but the scored pool is 50: objectives with two scored questions repeat by the second sitting.
- Two learners can share what they saw. Nothing technical prevents it.
