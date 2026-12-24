# BRKTRK tracker workflow audit

The baseline is [ab146bf](https://github.com/myldy20/BRKTRK/tree/ab146bfb718af17400c2a41d5502085ff21f671e). The audit covers the public browser host, its four packaged instruments, note entry, multi-track editing, mixer changes, offline reload and portable project recovery. The release archives and the project schema stay unchanged.

## Findings and fixes

| Priority | What a player could reproduce | Cause and change |
| --- | --- | --- |
| High | On a clean profile, PLAY advanced through a silent project. | The initial phrase had notes with unassigned instruments. PLAY now brings up the verified catalog. Tapping a card creates and auditions a sound. Only the original untouched preview can be auto-assigned. Edited material has an explicit ASSIGN action. |
| High | After creating a sound, S on a blank step still wrote an empty instrument. The phone editor could do the same. | The note field only changed pitch and the prepared editor inherited the blank row. Both paths now seed a new note with a valid chosen instrument. The note and instrument share one undo record. Explicit row references survive pitch-only edits. |
| High | A slot above 0F could turn into 0F during entry or a later pitch edit. | Three validators still assumed 16 instruments. They now accept 00 through FF and the empty sentinel. Free allocation skips missing targets referenced by a row or a parameter event. |
| High | Selecting an empty slot left the previous sound's knobs available. | The create panel now replaces the previous controls and owns a slot selector. A late package response checks that the target is still mounted in the same project. The picker survives a redraw of the same slot, including a delayed Worklet descriptor reply. A browser regression forces this redraw during FM creation. |
| High | Running the source tests could make the local Modal and Bogie choices disappear. | Three suites rebuilt the development catalog in the live working directory. Each now builds in its own temporary directory. A before/after catalog digest check confirmed that the installed release catalog stayed intact. |
| Medium | Abrupt mixer gain, pan and mute changes could create a sample discontinuity. | The post-insert stereo bus now interpolates gain coefficients over 4 ms. A change during a ramp starts at the current coefficient. The test covers a 192-frame transition across blocks at 48 kHz. |
| Medium | A browser smoke test could pass even with broken note input. | It injected a row through the store. It now uses the piano and pads, switches tracks, exercises Undo and verifies the saved project after a reload. The Node runner also discovers previously unlisted test files. |

## Working with a phrase

- **POLY**, **FM**, **MODAL** and **BOGIE** use the existing package loader and exact version pins. **+** adds a sound in a free slot. **EDIT** opens the selected sound. The preset arrows apply and audition a preset while stopped. A preset change affects every use of that instrument.
- **KEYS** writes the selected sound and pitch. With the cursor in NOTE, use **Q 2 W 3 E R 5 T 6 Y 7 U I**. Brackets change octave, minus writes OFF and Delete clears the pitch. STEP cycles through 0, 1, 2 and 4 rows. The automatic advance stops at the last row.
- **STEPS** toggles each of the 16 row pitches using the most recent entry pitch. The bar on a lit pad shows velocity. Select an existing row in the grid to edit it without toggling it.
- **TOOLS** adjusts velocity and probability. RET +3 adds one retrigger and CUT +3 releases the note after three host ticks. Tap again to remove that exact command. Occupied effects are preserved. Rotation moves the entire row, including automation. Transposition refuses an out-of-range result. CLEAR NOTES removes pitches and note-offs after confirmation, retaining the other columns.
- Select a **T** number in the current song row. A free track gets a new linked chain and phrase in a single undoable operation. A populated track opens the first linked phrase. Use the chain grid for the other phrases. **ALL** locks playback to Song. Tap again for automatic scope.
- Phrase edits affect every occurrence of the same ID. Duplicate and repoint before editing a single occurrence independently. Save a portable **.brktrk** file via **SAVE AS**.

## Reproduction and limits

Run the [browser checks](BROWSER_SMOKE.md) from a fresh checkout. For a manual pass, start from a clean profile, try each sound separately, change a preset, drag a knob, change tracks, toggle ALL, stop and restart. Confirm Undo and Redo around creating a track. Then switch to an empty instrument slot above 0F, create a sound there and write on an empty row. Confirm the same ID in the phone editor, the grid and the reopened file.

The Chromium probes measured nonzero Worklet output for each of the four engines on audition, Play and restart at desktop and phone viewport widths. A warm offline reload retained two instruments and restarted playback. The project file check compares canonical project data and uses a simulated file picker. These checks do not measure speaker output, physical touch targets, hardware latency, Safari, Bluetooth or long sessions under thermal load.

## Next priorities

1. Collect real device traces for first note latency, dropouts and live filter sweeps on Android and iOS. The mixer ramp covers the post-insert bus only. Engine parameter changes, preset replacement and note retriggers need their own listening tests.
2. Add a deterministic stereo audio export with explicit song length and effect tails. Keep portable project saves separate from rendered audio.
3. Extend the FX executor for repeated retriggers and volume ramps. The editor currently exposes the supported single-retrigger form.
4. Consolidate the successive playback and rendering layers. The active context renderer replaces the original playhead renderer at startup. Any new display must be tested against the fully booted compact build.
