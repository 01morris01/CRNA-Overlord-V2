# First run on the XREAL Aura: what to do and what it records

8 December 2026. Everything described here was built and checked in an EMULATOR (IWER, `tools/xr_diag_check.py`). Nothing has been seen on a device. Four things stay separate: **emulated result** (the check), **physical-device result** (none yet), **your visual acceptance** (none), **faculty review** (none). The numbers the diagnostics show on the glasses are the first physical-device results.

## The rest of the second run's list (11 December 2026, night)

Still from the owner's second run (staging `dec679f`, log `KKX-808`, a PHYSICAL-DEVICE result). Everything below was changed afterwards and is checked in the EMULATOR only (`tools/xr_owner3_check.py`: 37 of 37, and 23 of 23 with the tube left too deep). None of it has been seen in the glasses. Not accepted by the owner. Clinical statements are the owner's descriptions of practice or this build's own assumptions and are NOT faculty-reviewed.

| What happened in the glasses | What was found | What was changed |
|---|---|---|
| "The eyes remained open", even after the step was pressed | A fault in the drawing, not the dose alone. On a tilted head (sniffing position 15 degrees, 25 with the laryngoscope in hand) the eyelids, and the jaw, were drawn moving along the UN-tilted face: three.js keeps its own copy of those movements and was never told they had turned. A lid that slides 25 degrees off its line does not cover the eye. In the first run the dose was also too small (42 mg of propofol). | The drawing's copy is rebuilt whenever the head has turned 1.5 degrees (`js/head_tilt.js`). Lids are closed at every tilt (pictures 02 and 04 of the check). The jaw now opens along the face as well. |
| "You can't even open up the mouth with your hands" | Only the laryngoscope arriving at the lips opened it. | Pinch and hold at the chin: the mouth opens; draw the pinch away and it opens wider. An unresponsive patient's mouth stays open when you let go; a responsive one closes it. Registers "Open the mouth". |
| "I should be able to use my pointer finger to check the eyelids" | No object for it. | A pointing fingertip (or a pinch) on the lashes gives the finding ("No eyelash reflex." or "still present"; a patient who still has it blinks). |
| "Two lips or teeth, one is pink and floating", "the tongue looks weird" | Two causes. The jaw was drawn off its line (above). And with the blade out and the tube in, the airway model seen through the mouth's window was still drawn inside a mouth held wide. | With the blade out and the tube in, that model is not drawn and the mouth rests round the tube (jaw 0.7, was 1.2). With the blade in, the picture is the same as before apart from the jaw's direction. NOT YET JUDGED BY THE OWNER. |
| "When you put the blade in, it's not very easy" | The blade followed the hand's exact position and angle. | Guided, by default: bring the blade to the lips and it goes over the tongue to its seat and lifts by itself, the drawn glove on its handle. It stays when you let go. To take it out, hold the handle and draw back 8 cm. `?xrfree` in the address gives the old free blade. |
| Staged tube, "push it too far, it goes right main stem" | The stages were in the model already; nothing said them. | With the blade in, the tube's aim is held on the glottis; its depth is your hand's. A sign over the chest gives the depth at the teeth and what the eye can see pass the cords ("tip between the cords", "cuff at the cords", "cuff below the cords"). Pushed on, the tip enters the right main bronchus; the sign then gives the depth only. You find it with the stethoscope. |
| Tube "flipped", through the hand | It had been taken with the ray (fixed in `f5e403c`). | Checked again: taken by a pinch it is held between thumb, index and middle finger (picture 06). |
| Listening for the stomach and both lungs, misting | Buttons only. | A stethoscope lies on the head plate by the patient's left shoulder. Hold its chest piece on a ringed place (stomach, left chest, right chest) while a breath goes in: a sign and a sound give what is heard. The tube fogs outside the lips with each breath out. Head turned to the chest, the tube or the monitor for 1.2 s during a breath registers "chest rise", "misting", "end-tidal CO2". |
| Securing the tube | A button only. | A strip of tape beside the roll, opened over the tube at the lips, registers "Secure the tube". |
| Long line with a roller clamp | The head port gave the drug at once. | The roller clamp stands 11 cm to the left of the port, with a sign. Closed (as it starts), a push stays IN THE LINE and the patient has not had it; pinch the clamp to open it and the line flushes in. Open, a push goes straight in. Pinch again to close. |
| "There's no way to advance without the menu" | Nothing in the case waits for the menu, but several steps could only be registered there. | A sign over the chest shows the case's last sentence for 6 s, whatever you did. Steps now done by hand or by looking: open the mouth, lash reflex, blade, tube, blade out, cuff, stylet, circuit, stomach, lungs, chest rise, misting, end-tidal CO2, secure, plus the eye tape and the emergence steps from before. |

**Three things this build cannot do, stated plainly.**

1. **Hand breaths through the tube do not ventilate the patient.** The physiology engine takes hand breaths by mask and breaths from the ventilator, not hand breaths through a tube. With the circuit on the tube, a squeeze of the bag is HEARD (stethoscope) and SEEN (fogging) from this build's airway model, so a misplaced tube can be found, but the chest does not rise and the monitor shows nothing until the ventilator is on. What you heard and saw during hand breaths is registered when the ventilator starts (within 4 minutes). The sign says this once.
2. **A tube in a bronchus or the oesophagus is not given to the engine.** One-lung ventilation and gas in the stomach are not simulated. The stethoscope's findings there (one side only; gurgling over the stomach) come from where the tip is in this build's airway model: an engineering assumption that needs faculty review.
3. **Inspired agent is not shown.** The engine reports the dial setting and the end-tidal agent; it has no inspired value, so none is displayed. The end-tidal value rises slowly toward the dial (emulated: 0 to 1.05% in three minutes at a 2% dial with 2 L of oxygen and 2 L of air) and ONLY while fresh gas is flowing: with both flows at zero no agent reaches the patient.

**Not changed:** the APL valve after intubation (you said not to hold you to it: nothing was added), frame rate (waiting for the next log), spoken steps (time-out, ready, hand over), cricoid, train of four.

### The sequence for the next run (about 15 minutes, no menu needed)

1. Leads, probe, cuff as before. Pre-oxygenate with the mask.
2. Draw up propofol and the relaxant, bring them to the tray on your right. Connect at the port, push with your thumb, then **pinch the roller clamp** (left of the port). Watch the eyes close.
3. **Touch the lashes** with a fingertip. Tape the eyes (roll at the patient's left).
4. Take the mask off. **Pinch and hold at the chin** to open the mouth.
5. Laryngoscope in the left hand to the lips: it seats itself. Look at the teaching display.
6. Tube in the right hand (pinch its shaft), tip to the right corner of the mouth, then move your hand toward the mouth. Read the sign: stop at "cuff below the cords". Try pushing on once, then draw back.
7. Let go of the tube. Hold the blade's handle and draw back 8 cm; lay it down.
8. Cuff syringe onto the pilot balloon, pinch and hold. Pinch the stylet's ring. Circuit onto the tube.
9. Stethoscope: stomach, left, right, squeezing the bag with the other hand each time. Look at the tube for the fogging.
10. Ventilator on (panel at the machine). Look at the chest, then the monitor. Tape the tube.
11. Send the log code as before.

## After the second run in the glasses (11 December 2026, later the same day)

The owner ran staging `dec679f` for 24 minutes (log `KKX-808`). This is a PHYSICAL-DEVICE result. What the log and the owner's words showed, and what was changed. Everything changed is checked in the EMULATOR only (`tools/xr_owner2_check.py`, 27 of 27); none of it has been seen in the glasses yet. Clinical statements below are the owner's descriptions of practice and are NOT faculty-reviewed.

**What the log measured.** 10 to 16 frames a second. Of a frame's 55 to 97 ms, the page's own work was about 40 ms (25 of it issuing the draw calls); the rest was spent after the page was done, which is the graphics chip or the browser's compositor (the browser exposes no timer for it). 49 freezes longer than 0.8 s, the longest 8.2 s.

| What happened in the glasses | What was found | What was changed |
|---|---|---|
| "When I pick up the EKG leads it almost freezes", the same when pushing drugs | Every take of a thing was followed by a 4 to 8 s freeze, and every millimetre of plunger travel by about 0.9 s: the code that fits the drawn fingers onto the thing ran inside the frame. On the Mac it takes about 1 s, which the emulated checks never showed as a freeze. | The fit runs on another thread (`js/xr_grips_worker.js`). Your hand is drawn as tracked until the fit arrives, then closes on the thing. |
| The monitor showed nothing until a panel button was pressed | The case's clock only starts at "Start with the step list", pressed 9.6 minutes in. The leads, probe and cuff were on from the second minute. | In a headset the case starts by itself with the step list. The numbers appear as each monitor goes on. |
| "Instead of going in, it takes the drug off" | A pinch 2 mm nearer the barrel than the plunger took the syringe off the port (four times). | At the port a pinch anywhere on a syringe with drug in it pushes. To take it off: keep the pinch and draw it 13 cm away, or pinch it once it is empty. |
| "Pushing is slow", "it goes further than I want" | A plain hold pushes 0.5 mL a second; the freezes meant the hand's opening was seen late. Only 4.2 mL of propofol went in. | The plunger also follows your thumb: move the pinch toward the tip and it goes in as far as you move it. A plain hold still pushes slowly. It stops when the hand opens. |
| "When I try to place it, it went all the way back to the cart" | A thing let go more than 10 cm from its ringed place went back where it lives (17 times for syringes). | Let go within 22 cm, it goes to the nearest place that takes it; the port counts as nearer than the tray beside it. |
| "It's difficult to push things when you're at the head of the bed", "set those drugs next to me" | The port was at the elbow, 45 cm down the table; the cart 1.2 m behind. | In a headset there is an injection port on a post at the head of the bed, on your right, with a tray of six places for syringes beside it. A syringe that has been on the tray or the port lives on the tray from then on. NOT MODELED: the line's dead space, the roller clamp, the flush. The tray and post are plain shapes built in code, not a sourced model. |
| "The syringes are too close together" | They lay 3 to 4.5 cm apart; a pinch for the 10 mL took its neighbour. | In a headset the cart shows one syringe of each size, 10 cm apart; another appears when one is taken. |
| "I don't see a place where I can label" | The blank labels lay at the right end of the cart with no sign. | A LABELS sign over them; the message after drawing up says where they are. |
| The oxygen knob "still difficult" | One turn step was logged in 24 minutes; each take of the knob froze the picture. | With the knob held, lifting your hand is more and lowering it is less (12 mm a step). The wrist roll still works. |
| "Press to cycle the blood pressure ... an actual blood pressure ... you hear it" | The press gave a number at once. | A press starts a cuff cycle of 18 s with the sound of the pump and the valve; the number comes at the end. 18 s is an engineering figure, not a clinical one. |
| "The machine is too far ... you can't hold the mask and squeeze the bag", "the bag is green", "it looks flat" | The bag was on the machine's arm, 1.4 m from the face. | In a headset the bag hangs on a hose at the head of the bed, 50 cm from the mouth on your right, for the whole case. It is green. Its two shapes (filling, squeezed) are unchanged. A pinch within 6 cm of it squeezes. |
| "It started picking up the leads" when reaching for the tube; the tape came off when reaching for the mouth | Leads and tape could be taken off at any time. | In a headset a lead on its own site, the probe, the cuff and the eye tape stay on until emergence. A lead on the wrong site can still be moved. |
| "The eyes stay open" after propofol and fentanyl | 42 mg of propofol reached the patient (above). The eyes close when the engine's patient loses consciousness. | No change to the eyes. With the push fixed the dose can be given; this needs the next run. |

**Frame rate: what was tried, blind.** (1) Multisampling is off in a headset (four samples a pixel at 1920 x 1200 an eye is the largest single thing the graphics chip was asked for). Edges are rougher. `?xrsmooth` in the address turns it back on. (2) The picture-size step now waits 20 s and ignores a window with a freeze in it; the first version judged its one try across an 8 s freeze and gave up. (3) The position of every pickable thing was measured four or five times a frame; it is measured once. (4) The log now splits each frame's time into parts (`split` in each sample), so the next log says which part to cut.

**Not done this round:** opening the mouth by hand; the doubled lips or teeth and the tongue in the open mouth; a guided blade and a staged tube (oropharynx, cords, too deep into the right main bronchus); the tube's grip in the right hand; cuff syringe, stylet, circuit, listening to the stomach and chest, misting, switching to the ventilator, flows and vaporizer, by hand in the headset; checking the lash reflex with a finger; steps crediting themselves without the panel beyond the monitors.

## After the first run in the glasses (11 December 2026)

The owner ran staging `0f577e5` in the glasses for 11.5 minutes (log `BKR-114`, a closed session, hands and floor granted). This is the first PHYSICAL-DEVICE result for the operating room. What the log and the owner's words showed, and what was changed. Everything changed is checked in the EMULATOR only (`tools/xr_owner1_check.py`, 18 of 18); none of it has been seen in the glasses yet.

| What happened in the glasses | What was found | What was changed |
|---|---|---|
| "It made my height super high" | The glasses' own floor was wrong: hands were logged 1.5 to 2.0 m up when pointing at a panel. | Your eyes are put at standing height when the device's floor gives an eye height outside 1.35 to 1.90 m. The panel has **Set floor** (stand straight, press it), **Lower me** and **Raise me** (2.5 cm a press). What you set is saved on the glasses. |
| "There's no drugs to pull up" | The drug cart's top (vials, syringes, labels, drawn up by hand) existed but was opened from an unmarked spot on the machine. The airway and emergency carts open flat sheets that a headset cannot show: 34 presses on them did nothing visible. | The drug cart is laid out by itself beside the machine, with a DRUGS sign over it. The two carts now say where the drugs are. Their own drawers are still not built for the headset. |
| "It stays in my hand", "I couldn't drop that or put it back" | A thing taken with the ray rode on the hand until a ringed place was hit; the only way back was a button on the panel. | A pinch on nothing puts it back where it lives. A pinch whose ray passes within 12 cm of a ringed place puts it there. Setting a thing down on any surface is not modeled. |
| "A gray bag ... follows you around the room" | With the mask on, the flat page shows the reservoir bag in front of your eyes; the headset did the same. | In a headset the bag stays on the machine's bag arm. |
| The oxygen knob "doesn't stay", "takes too much time" | 40 knob steps were logged to open the oxygen: the wrist coming back turned it back. | Within one hold the knob turns only the way it first turned (a ratchet). To turn it the other way, let go and take it again. |
| "No way to press a button to run a blood pressure" | The monitor was pressed three times; in a headset that opened a flat screen and closed it again. | A press on the patient monitor takes a blood pressure now and reads it out on the panel. The reading is immediate (a real cuff's half minute is not modeled). |
| "Buggy or laggy", "some areas would lag" | 24 frames a second at first, 8 to 12 once the case ran (72 Hz display, 1920 x 1200 an eye). In the emulated profile the courtyard pool's mirror was drawing the whole building a second time for the whole session: it was judged once, at the entrance, where the session now begins. | The mirror is judged again whenever the room changes (emulated, 4x CPU throttle: 91 to 42 ms a frame). If frames are still longer than 30 ms the picture is drawn smaller in two steps (0.85, 0.72), and a step that does not help is taken back. |
| "Dark, or there's nothing there and then it loads" | Textures of hidden rooms were freed 2.5 s after the session began, which with the launch screen is before you reach the operating room. | They are freed after 4 s in a room, for the room you are in. Not confirmed as the cause: it needs the next run. |

Not changed yet, from the same run: the ECG leads and other things can only be taken from within their reach (about 1.5 m); things cannot be set down on a surface; the laryngoscopy could not be tried because the drugs could not be given; the simulation runs slow when frames are longer than 50 ms (the step is capped).

What the next log will show that this one could not: an event `floor` (the device's eye height and the correction), `put-down`, and `view-scale` (whether a smaller picture made frames shorter, which says whether the graphics chip or the processor is the limit).

## The front door (10 December 2026, after the owner's first run stayed on the flat page)

The owner opened staging on the glasses and got a web page in a window. The server holds no XR log from that run, so no immersive session
was started: "Enter XR" was a small chip behind a case started from flat panels. Changed:

- Where the browser offers an immersive session, the page is covered by one screen with one large button, **Enter the operating room**.
  Pressing it starts the session at once, closed (VR), the whole room drawn at full size around you. A second button, **See-through**,
  starts AR with the patient and equipment in your own room.
- With no case running, bay 1's patient is taken to the operating room by itself (the bay panel's own "Go without a plan, as practice":
  recorded as unplanned practice). You arrive at the head of the bed; the first thing to pinch is **Start with the step list** on the panel.
- Walking is real walking, 1:1. The floor discs are for places your own room is too small to walk to.
- Leaving the session brings the same screen back. "Use the flat page", or `?flat` at the end of the address, keeps the old page.
- Still flat, once per address: the certificate warning, the sign-in, and the first choice of character. The browser will not start an
  immersive session without one press on a page; no web page can skip that.
- The page now carries an app manifest (full-screen, its own icon). "Add to Home screen" / "Install" is offered by the browser only on an
  address whose certificate it trusts, which is the Tailscale name, not the home-network number.

EMULATED only (`tools/xr_launch_check.py`, 12 of 12). Not seen on the glasses.

## Moving, and moving the panels (10 December 2026, fourth round)

EMULATED only (`tools/xr_move_check.py`, 20 of 20). Not seen on the glasses. What the XREAL puck reports to a web page is NOT KNOWN: the
7 December test page listed one extra "controller or pointer" beside the two hands and the flat device test saw a mouse and a keyboard,
nothing more. So the puck is given three routes and the first device run says which one it uses.

- **Your legs.** A real step is the same step in the room, and the game now follows you: its own position and facing are your head's, and
  walking onto a place's spot (within 0.7 m) makes it your place. Your legs are never stopped by furniture.
- **The puck, route 1 (it has a touchpad or stick the page can read):** push forward or back to glide the way you look at 1.2 m/s; flick
  left or right to turn 30 degrees.
- **The puck, route 2 (it only presses):** a short press with its pointer on the floor stands you there; a press held longer than a third
  of a second glides you the way you look until you let go. While both hands are tracked the puck takes and presses nothing else.
- **The puck, route 3 (it acts as a keyboard):** arrow keys or W A S D.
- A glide stops at furniture and walls. Speeds, the 30 degrees and the 0.7 m are engineering assumptions.
- **Panels.** Point a hand's ray at an empty part of the case panel, the diagnostics panel, the large vital signs or the ventilator panel;
  pinch and hold; it goes with the ray, turned to you, nearer or further as you draw the hand in or push it out. Let go and it stays in the
  room. **Put the panels back** on the case panel undoes it. Not movable yet: the laryngoscopy teaching display and the small wrist vitals.
- **What to report from the device:** in Diagnostics, Events, the `input-added` lines now carry `rayMode`, `buttons` and `axes` for every
  source. Those three values for the puck decide which route is the real one. Each move is logged (`move-step`, `panel-moved`).

## Before you put the glasses on

1. Open the game on the staging address in the Aura's browser and sign in (the log is sent under your account; signed out, it stays on the glasses only).
2. Optional, for the settings and the resolution and foveation presets: open the page with `?xrdev=1` at the end of the address. Without it the adjusters are hidden and the defaults apply.
3. Start a case from a pre-op bay as usual ("With the step list"), then **Enter XR** and choose See-through (AR). VR works too; the log says which one you ran.

## At home: use the home-network address (fast, no Tailscale)

10 December 2026. With the glasses on the same Wi-Fi as the 3080, open

    https://192.168.1.78:8811/world/

The browser will say the connection is not private, because the certificate is made out to the Tailscale name and not to this number. Choose
**Advanced**, then **Proceed to 192.168.1.78**. It asks once. The page is then a secure page as far as the browser is concerned and Enter XR is
offered. Sign in again there (a different address is a different sign-in).

Measured from the Mac that day, the same 4.8 MB building file: 0.27 seconds over this address, 14.6 seconds over the Tailscale address.
Not tried on the glasses. The page registers no service worker, which is the one thing a browser refuses after a certificate warning.

**Why the Tailscale address is slow (found 10 December).** Proton VPN is running on the 3080. Tailscale on the box sends through the VPN, the
VPN gives it a different outside address for every destination, and no direct path can be made, so everything goes through a relay in San
Francisco. Nothing on the box was changed. To make the Tailscale address fast away from home, Proton VPN's split tunnelling would have to leave
Tailscale out of the VPN (or the VPN be off while testing): the owner's setting to change.

## If the page sits on "loading"

Measured from the Mac on 9 December 2026: the secure address (`https://3080-hub.tail9eadeb.ts.net:8811`) reaches the 3080 through a Tailscale
**relay** (`relay "sfo"`, "direct connection not established"), at about 0.43 MB/s. The same file over home Wi-Fi straight to the box
(`http://192.168.1.78:8810`) arrives at 5.4 MB/s. Opening a case took 74 seconds over the relay on the Mac; the glasses will not be faster.
Until that day the server also sent every file whole on every load.

- The first load of a build is slow: allow two to three minutes on the first page and again when the case opens. Leave the page open.
- From the build of 9 December the server answers "not changed" for files the browser already has, and compresses what it sends, so the second
  load of the same build is much shorter. Do not clear the site's data between loads.
- The real fix is a direct Tailscale path between the glasses and the 3080 (same Wi-Fi, both ends allowing Tailscale's UDP). That is a setting
  on the 3080 or the router; it has not been changed and is the owner's decision.
- The plain `http://192.168.1.78:8810` address is fast but a browser will not start an XR session from a page that is not secure.

## The sequence (about 20 minutes)

The diagnostics are opened from the case panel: **Diagnostics** (bottom row, beside Leave XR). The panel stands about 1 m in front of you; **Bring panel to me** moves it. Pages: Numbers, Events, Settings, Calibrate, Display. Every run has a code such as `KVN-482` in the top right: say it when you report.

| # | Do this | What it records |
|---|---|---|
| 1 | **Numbers.** Read the page once with your hands still. | The commit the server is running, session mode, blend mode, features granted, framebuffer and per-eye size, field of view and pixels per degree, frame rate, 1% low, worst frame, stalls, CPU time, draw calls, triangles, heap, hands tracked. Anything the browser does not give reads "unavailable: <reason>". |
| 2 | **Calibrate** (about 2 minutes, hands only, no squeeze). Touch five glowing balls with your index fingertip; pinch a small ball and carry it to a pad; pinch it and open your fingers as slowly as you can; turn a dial to three marks. After each part press how the DRAWN fingertip sat against your REAL one: On it, Short, Long, Left, Right, Above, Below, Can't tell. Point at an answer and pinch. | For each touch: the 3D distance from the drawn fingertip to the ball's middle and its split into right, up and forward. For each pinch: the gap between your fingertips at the grab and at the release, and the distance of the drop from the pad. For the slow open: the gap at which the release fired and the gap trace. For the dial: the angle error at each mark. Your four answers. All with the active settings. |
| 3 | **Display.** Read the legibility card at about 1 m and press the number of the smallest row you can read clearly. Repeat after each preset change (developer mode: scale presets need you to leave XR and enter again; foveation acts at once). | Which row, its size in pixels, millimetres and arcminutes at the measured distance, and the scale, foveation and framebuffer in force. After a foveation change it also logs the frame statistics ten seconds later. |
| 4 | **Pick up.** Close the panel. Pinch the oximeter probe and put it on the patient's finger by opening your hand over it. | A `pinch` event: which hand, the gap, how far from the thing; a `release` event with the gap and where it went. |
| 5 | **Syringe handling.** Drugs are drawn up in XR at the cart: pinch a vial to dock it, pinch an empty syringe, pinch the plunger rod and pull back to draw, then label it. In the room: take the syringe by its barrel, pull the plunger by pinching its rod, push the plunger at the IV port. | Each attempt with the distance from your pinch to the part it took, or, when it took nothing, the nearest things and how far; a refusal carries the game's own reason. |
| 6 | **Mask.** Pick up the mask and place it. | As 4. |
| 7 | **Blade and tube.** Pinch the laryngoscope by its handle and the tube by its grip. | As 4, plus the "hand lost while holding" event if tracking drops mid-hold. |
| 8 | **Circuit.** Pick up the breathing circuit and connect it. | As 4. |
| 9 | **Machine adjustments.** Poke the bag/vent selector; pinch and hold the flush; pinch an oxygen knob and roll your wrist; press a button on the ventilator panel. | Pokes (distance from fingertip to the button's middle), pokes that came near and missed, wrist-turn steps. |
| 10 | **Case completion.** Work through the step list and end the case. | Each step as it is ticked, stalls (long frames, with the files that were loading), tracking losses with their duration. |

You can reopen **Calibrate** or **Display** at any point; nothing else in the game changes while the calibration runs.

## Getting the log out (no download needed)

- **Send log** on the panel posts it to the game's own server, signed in (`<data>/xr-diag/`, newest 60 per account, 2 MB limit). The panel shows the code and "Sent".
- Leaving XR sends it by itself, and a copy stays on the glasses.
- After leaving XR, on the flat page: **Enter XR** card, then **XR diagnostics (last run)**: it shows the code and summary, can fetch the last log from the server, resend it, or show the JSON.
- The log holds the build, device, settings, events and one sample a second. It holds no password, token, user name or display name; the server refuses a log with such a field.

## What the log needs from the device, and what it cannot have

Needed from the device (these are the measurements the first run is for): immersive mode and blend mode; features granted; framebuffer size, per-eye viewport, field of view (from the projection matrix) and native scale; whether `fixedFoveation` reads back; `session.frameRate` and `supportedFrameRates`; frame times from the XR frame timestamps; draw calls, triangles, geometries and textures from the renderer; JS heap; whether the hand joints are present for each hand; tracking losses and their length; pinch gaps; drawn-fingertip errors; the stalls and what was loading; your answers.

Unavailable, said as such in the panel and the log when the browser does not give them:

- **GPU frame time**: only through `EXT_disjoint_timer_query_webgl2`; the log says whether the extension was found and how many queries answered.
- **CPU time per frame** is an approximation: the time from the frame's start to the end of the draw submit (JS only).
- **Compositor, display and motion-to-photon latency, pose prediction error**: WebXR gives no timing beyond frame timestamps.
- **Per-joint tracking confidence**: WebXR gives joint poses and radii only.
- **JS heap**: only if `performance.memory` exists (Chrome has it; the log says if not).
- **Temperature and battery**: not exposed.
- **Whether the drawn fingertip is on your real one**: not measurable by the browser; it is your answers.

## Settings you can change in developer mode

Grab reach (7 cm), reach for buttons and places (5 cm), reach for a place to put things (10 cm), laryngoscope and tube reach (6 cm), poke reach (14 mm), how long a lost hand keeps what it holds (0.3 s), pinch closes under (25 mm), pinch opens over (45 mm), poke lock-out (0.25 s), grab-not-button distance (30 mm), wrist roll per step of a knob (20 degrees), pinch distance that takes an instrument grip (35 mm). All are engineering assumptions, not clinical numbers. Each row has Reset; **Reset ALL** also clears the presets. The active values and which differ from the defaults are in every log.
