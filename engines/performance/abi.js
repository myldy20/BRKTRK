// SPDX-License-Identifier: GPL-3.0-only
// BRKTRK ABI v1 adapter, based on BRK DEV POLY (2026 Myldy design).
// The builder inserts the immutable spec and one Tone implementation.
const ABI_VERSION = 0x00010000, STATE_SCHEMA_VERSION = 1;
const MAX_POLYPHONY = 1, BRK_OK = 0, BRK_ERROR = 1;
const MODULE_DESCRIPTOR_BYTES = 84, ENGINE_DESCRIPTOR_BYTES = 76, PARAMETER_DESCRIPTOR_BYTES = 96;
const HEAP_BYTES = 4 * 1024 * 1024;
const MODULE_ID = spec.moduleId, ENGINE_ID = spec.engineId, DISPLAY_NAME = spec.displayName;
const VENDOR_NAME = "Myldy design", LICENSE_ID = "GPL-3.0-only";
const DEFAULTS = Object.fromEntries(spec.parameters.map(p => [p.abiId, p.defaultNormalized]));
const PARAMETER_DESCRIPTORS = spec.parameters.map(p => ({
  key: p.id, abiId: p.abiId, displayName: p.label, unit: p.unit, groupKey: p.group,
  type: p.values ? 1 : 0, plainMin: p.plainRange?.[0] ?? 0,
  plainMax: p.values ? p.values.length - 1 : p.plainRange?.[1] ?? 1,
  plainStep: p.values ? 1 : 0, enumValueCount: p.values?.length ?? 0,
}));

const EVENT = Object.freeze({
  NOTE_ON: 1,
  NOTE_OFF: 2,
  NOTE_CHOKE: 3,
  RETRIGGER: 4,
  PARAM_VALUE: 5,
  PARAM_RAMP: 6,
  ALL_NOTES_OFF: 7,
  RESET: 8,
});

function utf8Bytes(text) {
  const bytes = [];
  for (const character of text) {
    let codePoint = character.codePointAt(0);
    if (codePoint >= 0xd800 && codePoint <= 0xdfff) codePoint = 0xfffd;
    if (codePoint < 0x80) bytes.push(codePoint);
    else if (codePoint < 0x800) bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    else if (codePoint < 0x10000) {
      bytes.push(0xe0 | (codePoint >> 12), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

function createModule() {
  const buffer = new ArrayBuffer(HEAP_BYTES);
  const HEAPU8 = new Uint8Array(buffer);
  const HEAPF32 = new Float32Array(buffer);
  const view = new DataView(buffer);
  let cursor = 16384;
  let nextHandle = 0;
  const instances = new Map();
  // The host creates and retires performers on a shared module. Recycle
  // same-size staging, event and audio buffers outside the render loop.
  const allocated = new Map();
  const recycled = new Map();

  // Descriptor strings are brk_string_ref {offset, byte_size} into this
  // heap. They are interned once and never freed: the set is fixed at build
  // time and a host may hold a ref for as long as the module lives.
  const internedStrings = new Map();
  function internString(text) {
    const value = String(text ?? "");
    const existing = internedStrings.get(value);
    if (existing) return existing;
    const bytes = utf8Bytes(value);
    const ptr = cursor;
    cursor += (bytes.byteLength + 15) & ~15;
    if (cursor > HEAP_BYTES) throw new RangeError("BRKTRK voice heap exhausted");
    HEAPU8.set(bytes, ptr);
    const ref = Object.freeze({ offset: ptr, byteSize: bytes.byteLength });
    internedStrings.set(value, ref);
    return ref;
  }
  function writeStringRef(structOffset, text) {
    const ref = internString(text);
    view.setUint32(structOffset, ref.offset, true);
    view.setUint32(structOffset + 4, ref.byteSize, true);
  }

  const module = {
    HEAPU8,
    HEAPF32,
    HEAP32: new Int32Array(buffer),
    _malloc(size) {
      if (!Number.isSafeInteger(size) || size <= 0 || size > HEAP_BYTES) return 0;
      const bytes = (size + 15) & ~15;
      let ptr = recycled.get(bytes)?.pop();
      if (ptr === undefined) {
        if (cursor + bytes > HEAP_BYTES) return 0;
        ptr = cursor;
        cursor += bytes;
      }
      allocated.set(ptr, bytes);
      return ptr;
    },
    _free(ptr) {
      const bytes = allocated.get(ptr);
      if (!bytes) return;
      allocated.delete(ptr);
      if (!recycled.has(bytes)) recycled.set(bytes, []);
      recycled.get(bytes).push(ptr);
    },
    _brk_abi_version() { return ABI_VERSION; },

    // --- ABI descriptor surface -----------------------------------------
    // Each call writes its struct at dstOffset and returns the byte count it
    // needs. A host may pass capacity 0 to size the buffer first, which is
    // why the required size is returned even when nothing is written.
    _brk_module_descriptor(dstOffset, dstCapacity) {
      if (Number(dstCapacity) < MODULE_DESCRIPTOR_BYTES) return MODULE_DESCRIPTOR_BYTES;
      const base = Number(dstOffset);
      HEAPU8.fill(0, base, base + MODULE_DESCRIPTOR_BYTES);
      view.setUint32(base + 0, MODULE_DESCRIPTOR_BYTES, true);
      view.setUint32(base + 4, ABI_VERSION, true);
      view.setUint32(base + 8, ABI_VERSION, true);
      view.setUint32(base + 12, 1, true);
      writeStringRef(base + 16, MODULE_ID);
      writeStringRef(base + 24, DISPLAY_NAME);
      writeStringRef(base + 32, VENDOR_NAME);
      writeStringRef(base + 40, LICENSE_ID);
      view.setUint32(base + 48, 0, true);
      return MODULE_DESCRIPTOR_BYTES;
    },

    _brk_engine_descriptor(engineIndex, dstOffset, dstCapacity) {
      if (Number(engineIndex) !== 0) return 0;
      if (Number(dstCapacity) < ENGINE_DESCRIPTOR_BYTES) return ENGINE_DESCRIPTOR_BYTES;
      const base = Number(dstOffset);
      HEAPU8.fill(0, base, base + ENGINE_DESCRIPTOR_BYTES);
      view.setUint32(base + 0, ENGINE_DESCRIPTOR_BYTES, true);
      view.setUint32(base + 4, 0, true);
      writeStringRef(base + 8, ENGINE_ID);
      writeStringRef(base + 16, DISPLAY_NAME);
      view.setUint32(base + 24, 2, true);
      view.setUint32(base + 28, PARAMETER_DESCRIPTORS.length, true);
      view.setUint32(base + 32, STATE_SCHEMA_VERSION, true);
      view.setUint32(base + 36, MAX_POLYPHONY, true);
      view.setUint32(base + 40, 0, true);
      return ENGINE_DESCRIPTOR_BYTES;
    },

    _brk_parameter_descriptor(engineIndex, parameterIndex, dstOffset, dstCapacity) {
      if (Number(engineIndex) !== 0) return 0;
      const descriptor = PARAMETER_DESCRIPTORS[Number(parameterIndex)];
      if (!descriptor) return 0;
      if (Number(dstCapacity) < PARAMETER_DESCRIPTOR_BYTES) return PARAMETER_DESCRIPTOR_BYTES;
      const base = Number(dstOffset);
      HEAPU8.fill(0, base, base + PARAMETER_DESCRIPTOR_BYTES);
      view.setUint32(base + 0, PARAMETER_DESCRIPTOR_BYTES, true);
      view.setUint32(base + 4, descriptor.abiId, true);
      view.setUint32(base + 8, descriptor.type, true);
      view.setUint32(base + 12, 0, true);
      writeStringRef(base + 16, descriptor.key);
      writeStringRef(base + 24, descriptor.displayName);
      writeStringRef(base + 32, descriptor.unit);
      writeStringRef(base + 40, descriptor.groupKey);
      view.setFloat32(base + 48, DEFAULTS[descriptor.abiId] ?? 0, true);
      view.setFloat32(base + 52, descriptor.plainMin, true);
      view.setFloat32(base + 56, descriptor.plainMax, true);
      view.setFloat32(base + 60, descriptor.plainStep, true);
      view.setUint32(base + 64, descriptor.enumValueCount, true);
      return PARAMETER_DESCRIPTOR_BYTES;
    },

    _brk_instance_create() {
      const handle = (nextHandle += 1);
      instances.set(handle, { voice: null, sampleRate: 48000, maxBlockFrames: 0 });
      return handle;
    },

    _brk_instance_prepare(handle, preparePtr) {
      const instance = instances.get(Number(handle));
      if (!instance) return BRK_ERROR;
      const sampleRate = view.getFloat64(preparePtr + 8, true);
      instance.sampleRate = sampleRate > 0 ? sampleRate : 48000;
      instance.maxBlockFrames = view.getUint32(preparePtr + 16, true);
      instance.voice = new Voice(instance.sampleRate);
      return BRK_OK;
    },

    _brk_instance_activate(handle) { return instances.has(Number(handle)) ? BRK_OK : BRK_ERROR; },
    _brk_instance_deactivate(handle) { return instances.has(Number(handle)) ? BRK_OK : BRK_ERROR; },

    _brk_instance_reset(handle) {
      const instance = instances.get(Number(handle));
      if (!instance?.voice) return BRK_ERROR;
      instance.voice.reset();
      return BRK_OK;
    },

    _brk_instance_destroy(handle) {
      instances.delete(Number(handle));
      return BRK_OK;
    },

    // Patch state is a flat little-endian [abiId u16][value f32] table so a
    // preset round-trips through the host's opaque state path unchanged.
    _brk_instance_state_read(handle, statePtr, byteLength, _schemaVersion) {
      const instance = instances.get(Number(handle));
      if (!instance?.voice) return BRK_ERROR;
      // `[abiId u16][value f32]` little-endian pairs. State is a fixed
      // stateBytes block, so a preset that sets fewer parameters than the
      // block holds is padded with zeros; abiId 0 is not a parameter, so it
      // terminates rather than being written back as one.
      const count = Math.floor(Number(byteLength) / 6);
      for (let index = 0; index < count; index += 1) {
        const offset = statePtr + index * 6;
        const abiId = view.getUint16(offset, true);
        if (abiId === 0) break;
        instance.voice.setParam(abiId, view.getFloat32(offset + 2, true));
      }
      return BRK_OK;
    },

    _brk_instance_process(handle, processPtr) {
      const instance = instances.get(Number(handle));
      if (!instance?.voice) return BRK_ERROR;
      const frames = view.getUint32(processPtr + 4, true);
      const audioSpanPtr = view.getUint32(processPtr + 8, true);
      const eventPtr = view.getUint32(processPtr + 12, true);
      const eventCount = view.getUint32(processPtr + 20, true);
      const outputPtr = view.getUint32(audioSpanPtr + 4, true);
      const maxBlockFrames = view.getUint32(audioSpanPtr + 12, true);
      if (!frames || !outputPtr) return BRK_OK;

      const voice = instance.voice;
      const leftStart = outputPtr >>> 2;
      const rightStart = leftStart + maxBlockFrames;

      // Events carry a frame offset inside the block, so render in segments
      // between them rather than applying everything at the block boundary.
      let cursorFrame = 0;
      let offset = eventPtr;
      for (let index = 0; index < eventCount; index += 1) {
        const size = view.getUint16(offset, true);
        const type = view.getUint16(offset + 2, true);
        const frameOffset = Math.min(view.getUint32(offset + 4, true), frames);
        if (frameOffset > cursorFrame) {
          voice.render(frameOffset - cursorFrame, HEAPF32, HEAPF32, leftStart + cursorFrame, rightStart + cursorFrame);
          cursorFrame = frameOffset;
        }
        if (type === EVENT.NOTE_ON || type === EVENT.RETRIGGER) {
          voice.noteOn(
            view.getUint32(offset + 12, true),
            view.getInt16(offset + 16, true),
            view.getFloat32(offset + 20, true),
            type === EVENT.RETRIGGER,
          );
        } else if (type === EVENT.NOTE_OFF) {
          voice.noteOff();
        } else if (type === EVENT.NOTE_CHOKE || type === EVENT.ALL_NOTES_OFF) {
          voice.choke();
        } else if (type === EVENT.RESET) {
          voice.reset();
        } else if (type === EVENT.PARAM_VALUE) {
          voice.setParam(view.getUint32(offset + 12, true), view.getFloat32(offset + 16, true));
        } else if (type === EVENT.PARAM_RAMP) {
          voice.startRamp(
            view.getUint32(offset + 12, true),
            view.getFloat32(offset + 16, true),
            view.getFloat32(offset + 20, true),
            view.getUint32(offset + 24, true),
          );
        }
        offset += size > 0 ? size : 12;
      }
      if (cursorFrame < frames) {
        voice.render(frames - cursorFrame, HEAPF32, HEAPF32, leftStart + cursorFrame, rightStart + cursorFrame);
      }
      return BRK_OK;
    },
  };

  return module;
}

// The host awaits `Module({ wasmBinary })`. This engine's DSP is JavaScript,
// so the binary is accepted and ignored; the returned object exposes exactly
// the heap + `_brk_*` surface the ABI-v1 runtime drives.
globalThis.Module = async function Module() {
  return createModule();
};
