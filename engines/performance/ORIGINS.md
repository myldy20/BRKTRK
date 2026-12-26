# BRKTRK performance engines · 1.0.0

The BRKTRK project adapted these algorithms on 26 December 2026. The six
floating-point Worklet voices, UI mappings and patches are built from source
under GPL-3.0-only. Source and build instructions are available in
[BRKTRK](https://github.com/myldy20/BRKTRK/tree/main/engines/performance)
and `scripts/build-performance-engines.mjs`. Run `npm run build:store`
from the repository root with Node 22. Each package carries the GPL text and
the upstream MIT notices. No ROMs, firmware images, recorded samples or
third-party songs are used. The synths have their own parameter ranges and
sound. Firmware patches and hardware project files are incompatible.

## Sources and changes

- 808 draws on [ChooChooTracker's 808](https://github.com/paiheulevrai/Choochootracker/blob/d12970f20a8dbd913633eb45fb96561c3df5188e/chipnomad_lib/synth/bass808_voice.cpp)
  (ChipNomad and paiheulevrai, MIT, see ChooChoo-MIT.txt). It uses an
  independently selectable sub, glide in logarithmic pitch and a saturating
  drive stage. BRKTRK adds a pitch transient, edge correction and a resonant
  low pass. The phrase rhythm tool borrows the [EUC concept](https://github.com/paiheulevrai/Choochootracker/blob/d12970f20a8dbd913633eb45fb96561c3df5188e/tracker/tests/test_repeat_euclidean.cpp)
  and writes editable rows instead of a looping playback command.
- PHASE, VOX and CHIP adapt [SLOOP for FM-1](https://github.com/isod89/sloop-fm1/tree/bac9c05ea7627449405aa10e48da21d75b6c8c56/firmware/src)
  (GPL-3.0-only, © 2026 Leo Kuroshita / Hügelton Instruments).
  `eng_phase.c` uses the CrispyZebra phase curves. Here the mix and ring
  amounts are continuous. `eng_formant.c` supplies the vowel data and
  glottal-source cascade. This version adds a timed transition between any
  two points. `eng_lofi.c` informs the held converter, stepped triangle and
  noise generator. The extra wavetable shape is calculated on the fly.
- WIRE takes the excitation comb idea from SLOOP `eng_phys.c` and
  `phys_dsp.c` (Electrosmith, Emilie Gillet and the Felucca port by Leo
  Kuroshita, see Strings-MIT.txt). It uses a single fractional delay line,
  selectable pickup position, pitch transient, damping and saturation.
- SWARM uses [Jangada's superwave](https://github.com/zednaked/jangada/blob/b546675f965b15704b0d9f56c38401c777d98048/firmware/src/eng_analog.c)
  (GPL-3.0-only, © 2026 Leo Kuroshita / Hügelton Instruments). It has
  symmetric tuning, a sub, stereo difference signal, modulation and an
  envelope-controlled state variable filter.

Every instrument instance plays one note with its own envelope, pitch and
parameter state. SWARM's 3/5/7 setting counts oscillators, not polyphony.
For simultaneous notes use separate tracker lanes. The host loads the JS
module through the same ABI as BRK DEV POLY. The minimal WASM header is
required by the v1 packaging contract. All synthesis runs in JavaScript.

## Phrase tools

The scale keyboard follows [SLOOP's white-key mapping](https://github.com/isod89/sloop-fm1/blob/bac9c05ea7627449405aa10e48da21d75b6c8c56/tests/scale_test.c).
The chord intervals are adapted from [ChooChooTracker chord.cpp](https://github.com/paiheulevrai/Choochootracker/blob/d12970f20a8dbd913633eb45fb96561c3df5188e/chipnomad_lib/chord.cpp)
under the MIT notice above. BRKTRK sequences their pitches over available
Euclidean hits as ordinary tracker rows.
