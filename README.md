# BRKTRK

BRKTRK has two browser workspaces. [**Studio**](https://myldy20.github.io/BRKTRK/studio.html) is a touch-first sequencer with an expandable track list, a mixer, editable scenes and a live launcher. [**Classic**](https://myldy20.github.io/BRKTRK/) is the eight-track tracker built around reusable Song → Chain → Phrase → Instrument objects.

## Studio

[Open Studio](https://myldy20.github.io/BRKTRK/studio.html) · [Инструкция на русском](docs/STUDIO_RU.md)

Choose **Брейки** in Tracks or **+ Дорожка → Банк брейков** to audition [16 breaks cut from live drum performances](web/breaks/README.md) in the current scene or at their original tempos. Add one variation or put A and B in consecutive scenes. The sampler stores its slice markers, notes and audio in the project.

A fresh Studio opens **Сухой контакт** in song mode. [Browse the demos](https://myldy20.github.io/BRKTRK/studio.html#demos) or choose **Демо-песни** in the project menu. Audition three original songs and three new arrangements without changing the browser draft. Open any of them to edit the parts, or choose **Первый грув** for the original one-bar loop. [Track list and score credits](docs/STUDIO_RU.md#demo-songs).

Create a blank project from the project menu. Add instruments as needed, select and copy groups across scenes, or tap a part to edit notes, synthesis and effects. Studio includes six performance synths, FM-4, Prism, Steel and 303 with 85 factory patches in total, plus two-operator FM, electronic and acoustic drum models and a sample instrument. Track count has no fixed slot limit. The renderer has a 64-voice budget and device resources determine real-world capacity.

Open a pitched part and use **Клавиши** to step through notes or chords. **Тянуть** extends a note and **Пауза →** skips a step. Tap an occupied step before retuning a whole strum. **Подбор** auditions keys without writing. On desktop, use A–K for white keys, W E T Y U for black keys, Z/X for octaves, → to skip and = to extend.

Switch to **Пэды** to capture complete strums with individual string timing or practise rebuilding a part in a scene copy. **Сетка** edits individual voices. All three views share the same notes.

Choose **Фраза** to turn one bar into four. Edit the last beat or two, audition the ending with the band and compare it with **Было**. **Создать сцену** places the variation after the original. Drum and sampler parts have the same command in the bar menu.

Open **Идеи** to audition instrument-specific phrases against the current scene. Keep the rhythm, pitches or first two beats and generate a different response. The monophonic 303 uses overlapping gates for slides and velocity for accents. Try Silver, Square Bite and Warehouse with the XY pad. A coupled ladder filter, residual accent charge and pitch glide give previous 303 parts a different sound.

Open **Бас и ударные** in Tracks or the riff editor to compare three local bass and drum arrangements. Keep a player, pin selected attacks or rests, and regenerate just one take. **Все три в лайв** adds all three as editable scenes after the original. Undo removes them together. The same pin grid works in **Идеи** on individual tracks.

Open **Сцены → Развить рифф** to develop a motif into a chorus, bridge or breakdown. You can also start from a take such as **Развить B →** without committing it. Pick a bar from another scene on the same track, keep individual parts or leave space for vocals. **Собрать форму песни** adds the auditioned theme if needed, the chosen chorus, a bridge or breakdown and a reprise with a new ending. Undo restores the source. **Продолжить подбор** recalls the last audition and pins until the next edit. The chosen motif stays in the project even if its source scene is deleted.

On a synth track, open Sound and drag the XY pad to audition a held note or shape a playing part. Explore four operator routings in FM-4 or scan a stereo wavetable in Prism. Blend two patches, save sounds inside the project and give a scene its own patch without duplicating its track. Clip automation takes precedence over patch values.

Steel models a picked guitar or bass string with a movable pickup, a second take and automatic damping for short notes. Combine it with the stereo amplifier and cabinet insert to drive whole chords. On a drum track, switch between electronic and acoustic kits in Sound.

Build and reorder insert effects, draw parameter automation on each clip, or start from a rack preset. Low-band ducking can follow the timing and velocity of a kick. Select **Только бочка** for a sampler source to use the same slice roles as bass generation. Try the tempo-synced dub delay, phaser, wavefolder or beat repeat. Existing Studio files open with the original filter and drive order.

Open **Мастер** in Mixer or Live to set input gain, threshold, sample peak ceiling and release for playback and WAV capture. Older projects without master settings retain the previous soft saturation.

Slice a local file or resample one bar with its effects into a new scene. Find transients, drag boundaries, tune or reverse individual pads and rearrange hits without losing their timing. A scene owns its slice map. Trigger pads over the loop in Live and capture the performance in WAV. The sampler stores up to 12 seconds of 24 kHz mono audio per source.

Studio imports MIDI files with per-track instrument selection and marker-based scenes. Export MIDI or capture up to five minutes of live stereo output as a WAV. See the [quick start](docs/STUDIO_RU.md) for timing, recording and format limits.

Studio uses a separate browser draft and portable `.brks` projects. Open existing tracker projects in Classic. There is no automatic conversion between the two formats.

## Classic

This public-source candidate corresponds to Web 0.9.0. The original BRKTRK host is released under GNU GPL version 3 only (SPDX: GPL-3.0-only). See LICENSE and NOTICE.md for licensing and third-party credits.

### Play online

Open [BRKTRK on GitHub Pages](https://myldy20.github.io/BRKTRK/). The browser runs the tracker locally. Its 10 instruments offer 116 factory presets. The new 808, Swarm, Phase, Vox, Chip and Wire voices join Poly, FM, Modal and Bogie. Engine packages load on demand and projects retain their exact package hash.

[Как пользоваться новыми звуками, ладами и арпеджиатором](docs/PERFORMANCE_RU.md) · [Sources, changes and licenses](engines/performance/ORIGINS.md)

### First session

1. In **Phrase**, tap **BOGIE** for drums, **808** for sub bass or **WIRE** for a plucked string. The first tap creates and auditions the instrument.
2. Use **KEYS → JAM** to try a scale while stopped. **WRITE** enters pitches. **STEPS** toggles the 16 rows. Use **TOOLS** for per-row velocity, probability, retrigger and cut, or to rotate and transpose a phrase.
3. Try **TOOLS → EUCLID** to distribute hits over a cycle. Pick a chord to arpeggiate the hits. **ADD** preserves existing notes. **REWRITE** replaces notes and offs for the chosen sound and unassigned rows. The resulting notes are editable and one Undo restores the previous phrase.
4. Choose an empty track from **T1** and add another instrument with **+**. Press **ALL** then **PLAY** to hear the song. Tap **ALL** again to return to automatic playback scope.
5. Open **EDIT** to adjust the sound or audition presets. Use **SAVE AS** to keep a portable project file.

See the [tracker audit and shortcuts](docs/TRACKER_AUDIT.md) for editing behavior, verification and remaining limitations.

## Run it

Requirements: Node.js 22+, Python 3, and a current Chromium browser.

    npm run build:store
    npm run serve

To create the compact public artifact after building the store:

    npm run build:web

The output is written to `dist/` (generated only, never committed). Its runtime JS
and CSS are bundled without changing the modular source files in `web/`.
GitHub Actions tests `dist/` in Chromium and deploys it to Pages.

Open http://localhost:8080. Use a web server: opening web/index.html directly does not provide the required secure browser origin.

Development synth packages are generated locally; public engine packages are copied from locked release archives and verified before use. A project referring to an unavailable package must fail explicitly instead of silently replacing its engine.

## Test

    npm test
    npm run test:browser

Public CI runs on isolated GitHub-hosted Linux runners with read-only repository permissions, including fork pull requests. The private infrastructure used for full physical audio acceptance and production releases is separate.

BRKTRK remains under active development. Export musical projects frequently and keep backups. See CONTRIBUTING.md, docs/README.md and MIGRATION.md.

The Chromium smoke requires a local `google-chrome` binary after `npm run build:store`.
It checks actual browser bootstrap, both desktop/narrow viewports, and the
hash-verified development engine package. See [Browser Smoke](docs/BROWSER_SMOKE.md).
