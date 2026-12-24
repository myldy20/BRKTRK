// One-shot note input and preset browsing share the same verified Worklet as PLAY.
// Only the most recent request may sound after a package load / context resume.
(() => {
  const stores = globalThis.BRKTRKStores;
  const engine = globalThis.BRKTRKProductionEngineBootstrap;
  const ready = globalThis.BRKTRKAudioReadiness;
  let serial = 0;
  const cancel = () => { serial += 1; };
  const stopped = () => stores.transport.runtime.snapshot().phase === "stopped";
  const slotAt = id => stores.project.getState().instrumentPool?.[id];

  async function play({ instrumentId, note, velocity = 100, track = state.track, durationMs = 240 }) {
    const request = ++serial;
    const instrument = slotAt(instrumentId);
    if (!instrument || !stopped()) return false;
    const stillCurrent = () => request === serial && instrument === slotAt(instrumentId) && stopped();
    const send = () => engine.audition({ instrumentId, note, velocity, track, durationMs });
    try {
      if (audio.context?.state === "running" && ready.snapshot().ready && send()) return true;
      // Starting/resuming is initiated by the input gesture, never by page load.
      if (audio.ready && audio.context?.state === "running") {
        await globalThis.BRKTRKProductionEngineStoreSync.whenSynchronized();
        if (!stillCurrent()) return false;
        if (ready.snapshot().ready && send()) return true;
      }
      await ready.ensureReady({ source: "note-preview" });
      if (!stillCurrent()) return false;
      if (send()) return true;
      setStatus("PREVIEW UNAVAILABLE · CHECK SOUND", "amber");
    } catch (error) {
      if (stillCurrent()) {
        console.warn("Note preview failed", error);
        setStatus("AUDIO FAILED · RETRY PREVIEW", "danger");
      }
    }
    return false;
  }

  function previewSlot(instrumentId) {
    const row = phrase(state.phrase, false)?.[state.phraseRow];
    return play({ instrumentId, note: row?.note >= 0 ? row.note : 60, velocity: 100 });
  }
  stores.project.subscribe("project", change => {
    if (change.subtype === "file.replace" || change.path?.[0] === "instrumentPool") cancel();
  });
  globalThis.BRKTRKNotePreview = Object.freeze({ play, previewSlot, cancel });
})();
