// Pure transformations. Callers commit the result as one Phrase row range.
// Preserve the whole row (including unknown FX and parameter events) on rotation.
(() => {
  "use strict";
  const codes = ["KeyQ", "Digit2", "KeyW", "Digit3", "KeyE", "KeyR", "Digit5",
    "KeyT", "Digit6", "KeyY", "Digit7", "KeyU", "KeyI"];
  function changeRows(rows, action, index, slot) {
    const next = structuredClone(rows);
    const current = next[index];
    switch (action) {
      case "left": next.push(next.shift()); break;
      case "right": next.unshift(next.pop()); break;
      case "up":
      case "down": {
        const delta = action === "up" ? 1 : -1;
        for (const row of next) {
          if (row.note < 0) continue;
          row.note += delta;
          if (row.note < 0 || row.note > 127) throw Error("PITCH LIMIT · PHRASE UNCHANGED");
        }
        break;
      }
      case "assign":
        if (!Number.isInteger(slot) || slot < 0 || slot > 255) throw Error("PICK AN INSTRUMENT");
        for (const row of next) if (row.note >= 0 && row.instrument === -1) row.instrument = slot;
        break;
      case "clear":
        for (const row of next) row.note = -1;
        break;
      case "repeat":
      case "cut": {
        // Six ticks per row at the default groove. RET accepts a high
        // nibble wait and a zero low nibble. Never replace a custom command.
        const [command, value] = action === "repeat" ? [5, 0x30] : [1, 3];
        const lane = current.fx.findIndex(fx => fx.command === command && fx.value === value);
        if (lane >= 0) current.fx[lane] = { command: 0, value: 0 };
        else {
          if (current.note < 0) throw Error("SELECT A NOTE FIRST");
          const empty = current.fx.findIndex(fx => fx.command === 0 && fx.value === 0);
          if (empty < 0) throw Error("ALL FX SLOTS IN USE");
          current.fx[empty] = { command, value };
        }
        break;
      }
      default: throw Error("UNKNOWN PHRASE TOOL");
    }
    return next;
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { changeRows, codes };
  if (typeof document === "undefined") return;

  const { project, navigation } = globalThis.BRKTRKStores;
  const commands = globalThis.BRKTRKCommands;
  const sound = globalThis.BRKTRKSoundEditRenderer;
  const fields = globalThis.BRKTRKFieldSchema;
  const entry = navigation.entryState;
  const preview = globalThis.BRKTRKNotePreview;
  const shelf = document.createElement("section");
  shelf.id = "phraseTools";
  shelf.setAttribute("aria-label", "Phrase tools");
  shelf.innerHTML = `
    <div class="pt-start">
      <div class="pt-caption"><strong>CHOOSE A SOUND</strong>
        <span class="pt-message" role="status">Loading instruments…</span>
        <button type="button" data-do="cancel" aria-label="Cancel adding instrument">×</button>
      </div>
      <div class="pt-engines"></div>
    </div>
    <div class="pt-editor" hidden>
      <div class="pt-bar">
        <select class="pt-track" aria-label="Track in this song row"></select>
        <select class="pt-slot" aria-label="Write instrument"></select>
        <button type="button" data-do="add" aria-label="Add instrument" title="Add instrument in a free slot">+</button>
        <button type="button" data-do="sound" title="Edit sound and presets">EDIT</button>
        <button type="button" data-mode="keys">KEYS</button>
        <button type="button" data-mode="steps">STEPS</button>
        <button type="button" data-mode="tools">TOOLS</button>
      </div>
      <div class="pt-unassigned" hidden>
        <span></span><button type="button" data-do="assign">ASSIGN</button>
      </div>
      <div class="pt-body">
        <div class="pt-input">
          <button type="button" data-do="oct-down" aria-label="Octave down" title="Octave down [">−</button>
          <button type="button" data-do="preview" title="Preview last pitch"></button>
          <button type="button" data-do="oct-up" aria-label="Octave up" title="Octave up ]">+</button>
          <button type="button" data-do="advance" title="Advance cursor after writing"></button>
          <button type="button" data-do="off" title="Note off (–)">OFF</button>
          <button type="button" data-do="erase" title="Remove note (Delete)">ERASE</button>
          <button type="button" data-do="all" aria-label="Play all tracks in Song mode" title="Use SONG for all tracks, press again for AUTO">ALL</button>
        </div>
        <div class="pt-keys" aria-label="Write notes"></div>
        <div class="pt-steps" aria-label="Toggle steps" hidden></div>
        <div class="pt-tools" hidden>
          <div class="pt-params">
            <strong></strong>
            <label>VEL <input aria-label="Row velocity" type="range" min="1" max="127"><output></output></label>
            <label>CHANCE <input aria-label="Row probability" type="range" min="0" max="100"><output></output></label>
          </div>
          <div class="pt-actions">
            <button type="button" data-do="repeat" title="Toggle a retrigger 3 ticks after this note">RET +3</button>
            <button type="button" data-do="cut" title="Toggle a cut 3 ticks after this note">CUT +3</button>
            <button type="button" data-do="left" title="Rotate all rows left">← ROT</button>
            <button type="button" data-do="right" title="Rotate all rows right">ROT →</button>
            <button type="button" data-do="down" title="Transpose phrase down a semitone">−1 ST</button>
            <button type="button" data-do="up" title="Transpose phrase up a semitone">+1 ST</button>
            <button type="button" data-do="clear" title="Remove notes and offs in this phrase. Preserve all other fields.">CLEAR NOTES</button>
          </div>
        </div>
      </div>
    </div>`;
  $(".phrase-subpane").append(shelf);
  const find = selector => shelf.querySelector(selector);
  const action = name => find(`[data-do="${name}"]`);
  const selector = find(".pt-slot");
  const trackSelect = find(".pt-track");
  let trackStamp = "";
  const engines = find(".pt-engines");
  const message = find(".pt-message");
  const [velocity, chance] = shelf.querySelectorAll("input");
  const pool = () => project.getState().instrumentPool;
  const needsInstrument = () => !Object.keys(pool()).length;
  const selected = () => Number(selector.value);
  const current = () => phrase(state.phrase, false)?.[state.phraseRow];
  const dispatch = (type, options = {}) => commands.dispatch({ type, source: "phrase-tools", ...options });
  const compact = () => matchMedia("(max-width:760px), (max-height:680px)").matches;
  let mode = compact() ? "" : "keys";
  let adding = false, busy = false, catalogToken = 0, pitchClass = 0, previousPool = "";
  const pitch = () => Math.min(127, (entry.getPreparedEntry().octave + 1) * 12 + pitchClass);
  const readyForEdit = () => globalThis.BRKTRKInputSafety?.finalizeAllContinuousGestures("phrase-tools")?.ok !== false;

  const keys = codes.map((code, index) => {
    const key = document.createElement("button");
    key.type = "button";
    key.dataset.pitchIndex = String(index);
    const shortcut = document.createElement("kbd");
    shortcut.textContent = code.at(-1);
    key.append(["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B", "C"][index], shortcut);
    key.className = code.startsWith("Digit") ? "pt-black" : "pt-white";
    key.style.gridColumn = String([1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 15][index]) + " / span 2";
    find(".pt-keys").append(key);
    return key;
  });
  const pads = Array.from({length: PHRASE_ROWS}, (_, index) => {
    const pad = document.createElement("button");
    pad.type = "button";
    pad.dataset.stepIndex = String(index);
    pad.innerHTML = `<span>${hex(index)}</span><b></b>`;
    find(".pt-steps").append(pad);
    return pad;
  });

  const soundTypes = {
    "brk-dev-poly": ["POLY", "Analog"],
    "brk-dev-fm": ["FM", "Digital"],
    "brk-modal": ["MODAL", "Resonator"],
    "brk-bogie": ["BOGIE", "Drums"],
  };
  function freeSlot() {
    const excluded = fields.inboundReferenceIds({ model: project.getState() }, "instrument");
    return fields.firstMissingReference(pool(), excluded);
  }
  async function loadChoices() {
    const token = ++catalogToken;
    engines.replaceChildren();
    message.textContent = "Loading instruments…";
    try {
      const candidates = await sound.ensureCatalog();
      if (token !== catalogToken) return;
      const choices = sound.catalogEngineChoices(candidates).filter(item => item.compatible);
      if (!choices.length) throw Error("No compatible engines");
      for (const choice of choices) {
        const item = candidates[choice.index].entry;
        const [name, subtitle] = soundTypes[item.engineId] ?? [choice.label, item.version];
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.engine = item.engineId;
        button.title = `Create ${choice.label} · ${item.version} and preview`;
        const detail = document.createElement("small");
        detail.textContent = subtitle;
        button.append(name, detail);
        button.addEventListener("click", () => void create(button, item));
        engines.append(button);
      }
      message.textContent = "Tap to create & hear";
    } catch (error) {
      if (token !== catalogToken) return;
      message.textContent = error.message;
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "RETRY";
      retry.addEventListener("click", loadChoices);
      engines.append(retry);
    }
  }
  async function create(button, item) {
    if (busy || !readyForEdit()) return;
    const id = freeSlot();
    if (id == null) { message.textContent = "No free slots"; return; }
    if (state.playing) { message.textContent = "Stop before adding a sound"; return; }
    busy = true;
    message.classList.remove("a4a-error");
    for (const control of engines.children) control.disabled = true;
    action("cancel").disabled = true;
    try {
      const ok = await sound.createFromCatalog(id, item, button, message);
      if (!ok) return;
      entry.selectWriteInstrument(id);
      adding = false;
      await dispatch("sound.selectInstrument", { index: id });
      message.textContent = "Tap to create & hear";
      void preview.previewSlot(id);
    } finally {
      busy = false;
      for (const control of engines.children) control.disabled = false;
      action("cancel").disabled = false;
      refresh();
    }
  }

  function showInstruments() {
    if (commands.runtime.activeWorkspace !== "phrase") void dispatch("workspace.select", { workspace: "phrase" });
    adding = !needsInstrument();
    refresh();
    engines.querySelector("button")?.focus({ preventScroll: true });
  }

  function paintHead(playhead) {
    if (mode !== "steps") return;
    const index = playhead?.step >= 0 && playhead.phraseId === state.phrase ? playhead.phraseRow : -1;
    for (const pad of pads) pad.classList.toggle("running", Number(pad.dataset.stepIndex) === index);
  }
  function updateSlots() {
    const cellIds = project.getState().song[state.songRow];
    const signature = [state.songRow, ...cellIds].join("/");
    if (trackStamp !== signature) {
      trackStamp = signature;
      trackSelect.replaceChildren(...cellIds.map((id, i) => {
        const title = id === EMPTY ? "+ New phrase" : "Chain " + hex(id);
        const option = new Option(`T${i + 1} · ${title}`, i);
        option.dataset.row = String(state.songRow);
        option.dataset.chain = String(id);
        return option;
      }));
    }
    trackSelect.value = cellIds[state.track] === EMPTY ? "" : String(state.track);
    trackSelect.title = `Song row ${hex(state.songRow)} · Switch track or create a new linked phrase`;
    const instruments = pool();
    const slots = Object.keys(instruments);
    const slot = entry.getWriteInstrument(instruments);
    const names = slots.map(id => {
      const instrument = instruments[id];
      const name = instrument.presetRef?.name || instrument.name?.replace(/^BRK (DEV )?/, "") || "Instrument";
      return `${hex(id)} · ${name}`;
    });
    const stamp = JSON.stringify(names);
    if (stamp !== previousPool) {
      selector.replaceChildren(...slots.map((id, i) => new Option(names[i], id)));
      previousPool = stamp;
    }
    selector.value = String(slot);
    selector.title = `Write with ${selector.selectedOptions[0]?.textContent}`;
  }
  function drawSlider(input, value) {
    if (input !== document.activeElement || !input.hasAttribute("data-editing")) input.value = String(value);
    input.nextElementSibling.textContent = input.value + (input === chance ? "%" : "");
  }
  function refresh() {
    const empty = needsInstrument();
    const choose = empty || adding;
    find(".pt-start").hidden = !choose;
    find(".pt-editor").hidden = choose;
    action("cancel").hidden = empty;
    if (choose) {
      if (!catalogToken) void loadChoices();
      return;
    }
    updateSlots();
    const rows = phrase(state.phrase, false);
    const step = current();
    if (!step) return;
    const missing = rows.filter(row => row.note >= 0 && row.instrument === EMPTY).length;
    find(".pt-unassigned").hidden = !missing;
    find(".pt-unassigned span").textContent = `${missing} NOTE${missing === 1 ? "" : "S"} WITHOUT SOUND`;
    action("assign").textContent = `ASSIGN ${hex(selected())}`;
    for (const tab of shelf.querySelectorAll("[data-mode]")) {
      tab.setAttribute("aria-pressed", String(tab.dataset.mode === mode));
    }
    find(".pt-body").hidden = !mode;
    if (!mode) return;
    find(".pt-input").hidden = mode === "tools";
    for (const section of ["keys", "steps", "tools"]) find(".pt-" + section).hidden = section !== mode;
    const { octave, editStep } = entry.getPreparedEntry();
    action("preview").textContent = `▶ ${noteName(pitch())}`;
    action("advance").textContent = `STEP ${editStep}`;
    action("all").setAttribute("aria-pressed", String(state.p35?.scopeLocked && state.p35.lockedScope === "song"));
    action("oct-down").disabled = octave <= -1;
    action("oct-up").disabled = octave >= 9;
    if (mode === "keys") {
      keys.forEach((key, i) => {
        const note = (octave + 1) * 12 + i;
        key.disabled = note > 127;
        key.title = note > 127 ? "Out of range" : `${noteName(note)} · ${codes[i].at(-1)}`;
        key.setAttribute("aria-label", key.title);
        key.classList.toggle("pt-lit", step.note === note);
      });
    } else if (mode === "steps") {
      pads.forEach((pad, i) => {
        const row = rows[i];
        const text = row.note === EMPTY ? "·" : noteName(row.note);
        pad.lastElementChild.textContent = text;
        pad.title = `Row ${hex(i)} · ${text} · ${row.instrument < 0 ? "--" : hex(row.instrument)}`;
        pad.setAttribute("aria-pressed", String(row.note !== EMPTY));
        pad.classList.toggle("pt-off", row.note === NOTE_OFF);
        pad.classList.toggle("pt-current", i === state.phraseRow);
        pad.style.setProperty("--pt-vel", `${Math.round(row.velocity / 127 * 100)}%`);
      });
      paintHead(state.playhead);
    } else {
      find(".pt-params strong").textContent = `ROW ${hex(state.phraseRow)}`;
      drawSlider(velocity, step.velocity);
      drawSlider(chance, step.condition?.probability ?? 100);
      for (const [name, command, value] of [["repeat", 5, 48], ["cut", 1, 3]]) {
        action(name).setAttribute("aria-pressed", String(step.fx.some(fx =>
          fxCommandCode(fx) === command && fxValueByte(fx) === value)));
      }
    }
  }
  let pendingFrame = 0;
  function scheduleRefresh() {
    if (pendingFrame) return;
    pendingFrame = requestAnimationFrame(() => { pendingFrame = 0; refresh(); });
  }

  async function write(value, row = state.phraseRow, advance = true) {
    if (needsInstrument()) return showInstruments();
    if (!readyForEdit()) return;
    const phraseId = state.phrase;
    const slot = entry.getWriteInstrument(pool());
    if (commands.runtime.activeWorkspace !== "phrase") await dispatch("workspace.select", { workspace: "phrase" });
    if (state.focus.pane !== "phrase" || state.focus.col !== 0 || state.focus.row !== row) {
      await dispatch("cursor.select", { pane: "phrase", col: 0, row, focus: true, transient: true });
    }
    if (state.phrase !== phraseId || !pool()[slot]) return;
    const before = project.phraseSteps.read(phraseId, row);
    const prepared = entry.getPreparedEntry();
    const transaction = value < 0 ? null : BRKTRKPreparedEntryTransaction.create({
      phrase: phraseId, row, before, note: value, instrument: slot,
      velocity: prepared.locked ? prepared.velocity : before.velocity,
    });
    const result = await dispatch("note.write", { value, transaction, preview: value >= 0 && prepared.preview });
    if (result?.ok === false) return;
    if (value >= 0) pitchClass = Math.max(0, Math.min(12, value - (prepared.octave + 1) * 12));
    const next = Math.min(PHRASE_ROWS - 1, row + prepared.editStep);
    if (advance && next !== row && state.phrase === phraseId && state.phraseRow === row) {
      await dispatch("cursor.select", { pane: "phrase", row: next, col: 0, focus: true, transient: true });
    }
    refresh();
  }

  function transform(name) {
    if (!readyForEdit()) return;
    const id = state.phrase;
    const rows = Array.from({ length: PHRASE_ROWS }, (_, i) => project.phraseSteps.read(id, i));
    const slot = selected();
    if (name === "assign" && !pool()[slot]) return;
    if (name === "clear" && !confirm(`Clear all notes and note offs in Phrase ${hex(id)} everywhere it is used? FX, velocity and instruments will stay.`)) return;
    const after = changeRows(rows, name, state.phraseRow, slot);
    const result = project.phraseSteps.replaceRows(id, 0, after, {
      source: "phrase-tools", transaction: { kind: "phrase-tools", action: name, phraseId: id },
    });
    setStatus(result.mutated ? `PHRASE ${hex(id)} · ${name.toUpperCase()}` : "NO CHANGE");
    refresh();
  }

  async function onAction(button) {
    if (button.dataset.mode) {
      mode = mode === button.dataset.mode ? "" : button.dataset.mode;
    } else if (button.dataset.pitchIndex != null) {
      await write((entry.getPreparedEntry().octave + 1) * 12 + Number(button.dataset.pitchIndex));
    } else if (button.dataset.stepIndex != null) {
      const row = Number(button.dataset.stepIndex);
      const before = project.phraseSteps.read(state.phrase, row);
      await write(before.note === EMPTY ? pitch() : EMPTY, row, false);
    } else {
      switch (button.dataset.do) {
        case "preview": void preview.play({ instrumentId: selected(), note: pitch() }); break;
        case "off": await write(NOTE_OFF); break;
        case "erase": await write(EMPTY); break;
        case "advance": await dispatch("note.editStep"); break;
        case "all":
          if (state.p35?.scopeLocked && state.p35.lockedScope === "song") {
            globalThis.BRKTRKI1ScopeControls?.applyAutoScope("phrase-tools");
          } else await dispatch("scope.set", { scope: "song" });
          break;
        case "oct-up": case "oct-down":
          await dispatch("note.octave", { delta: button.dataset.do === "oct-up" ? 1 : -1 });
          if (entry.getPreparedEntry().octave === 9) pitchClass = Math.min(pitchClass, 7);
          break;
        case "add": adding = true; break;
        case "cancel": adding = false; break;
        case "sound":
          if (!readyForEdit()) return;
          await dispatch("sound.selectInstrument", { index: selected() });
          await dispatch("workspace.select", { workspace: "sound" });
          break;
        default: transform(button.dataset.do);
      }
    }
    refresh();
  }
  function report(error) {
    setStatus(String(error.message ?? error), "amber");
    refresh();
  }
  shelf.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button || button.disabled || engines.contains(button)) return;
    void onAction(button).catch(report);
  });
  trackSelect.addEventListener("change", async () => {
    const option = trackSelect.selectedOptions[0];
    if (!option || !readyForEdit()) { refresh(); return; }
    const chain = Number(option.dataset.chain);
    const result = await dispatch("context.trackPhrase", {
      row: Number(option.dataset.row), track: Number(option.value), chain, create: chain === EMPTY,
    });
    if (result?.ok !== false) {
      preview.cancel();
      entry.selectWriteInstrument(null);
    }
    trackSelect.blur();
    refresh();
  });
  selector.addEventListener("change", () => {
    if (!readyForEdit()) { refresh(); return; }
    const writingSlot = selected();
    entry.selectWriteInstrument(writingSlot);
    void dispatch("sound.selectInstrument", { index: writingSlot });
    void preview.previewSlot(writingSlot);
    selector.blur();
    refresh();
  });

  // One undo entry per drag. A follow/cursor move or reopen cannot redirect it.
  for (const input of [velocity, chance]) {
    let target = null;
    input.addEventListener("input", () => {
      target ??= { id: state.phrase, row: state.phraseRow, step: current() };
      input.dataset.editing = "true";
      input.nextElementSibling.textContent = input.value + (input === chance ? "%" : "");
    });
    input.addEventListener("change", () => {
      const origin = target;
      target = null;
      delete input.dataset.editing;
      if (origin && origin.step === current() && origin.id === state.phrase && origin.row === state.phraseRow) {
        const meta = { source: "phrase-tools" };
        if (input === velocity) project.phraseSteps.setField(origin.id, origin.row, "velocity", Number(input.value), meta);
        else project.phraseSteps.setCondition(origin.id, origin.row, { ...origin.step.condition, probability: Number(input.value) }, meta);
      }
      refresh();
    });
  }
  document.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey
        || event.shiftKey || event.target.closest?.("input, select, textarea, [contenteditable]")
        || document.querySelector("dialog[open]") || entry.getActiveSheet() || heldKeys.size
        || commands.runtime.activeWorkspace !== "phrase" || state.focus.pane !== "phrase"
        || state.focus.col !== 0 || adding) return;
    const index = codes.indexOf(event.code);
    const name = { BracketLeft: "oct-down", BracketRight: "oct-up", Delete: "erase", Minus: "off" }[event.code];
    if (index < 0 && !name) return;
    event.preventDefault();
    if (event.repeat) return;
    if (needsInstrument()) { showInstruments(); return; }
    const key = index >= 0 ? keys[index] : action(name);
    if (index >= 0 && (entry.getPreparedEntry().octave + 1) * 12 + index > 127) return;
    void onAction(key).catch(report);
  });

  project.subscribe("project", change => {
    if (change.subtype === "instrument.parameter") return;
    if (change.subtype === "instrument.create") {
      entry.selectWriteInstrument(change.path[1]);
      adding = false;
    }
    if (change.transaction?.trackCreation) entry.selectWriteInstrument(null);
    if (change.subtype === "file.replace") {
      entry.selectWriteInstrument(null);
      pitchClass = 0;
      adding = false;
    }
    scheduleRefresh();
  });
  navigation.subscribe("navigation", change => {
    if (change.subtype === "sound.instrument" && pool()[state.instrument]) {
      entry.selectWriteInstrument(state.instrument);
    }
    scheduleRefresh();
  });
  commands.subscribe(scheduleRefresh);
  BRKTRKRenderRuntime.registerAfterRender("phrase-tools", scheduleRefresh);
  globalThis.BRKTRKPhraseTools = Object.freeze({ needsInstrument, showInstruments, paintHead, refresh });
  refresh();
})();
