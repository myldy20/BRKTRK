#!/usr/bin/env python3
"""Generate Bogie factory states and host snapshots deterministically from source."""
import json
import math
import re
import struct
import sys
import zlib
from pathlib import Path

out = Path(sys.argv[1] if len(sys.argv) > 1 else 'build/brk-bogie-factory/presets')
registry = json.loads(Path('engines/brk-bogie/parameter-registry.json').read_text())['parameters']
rows = json.loads(Path('engines/brk-bogie/factory/presets.json').read_text())
if len(registry) != 8 or len(rows) != 24 or {row[1] for row in rows} != set(range(12)):
    raise ValueError('factory bank must cover all twelve models with 24 presets')
engine_hash = 2166136261
for byte in b'brk-bogie':
    engine_hash = ((engine_hash ^ byte) * 16777619) & 0xffffffff
out.mkdir(parents=True, exist_ok=True)
items = []
for row in rows:
    name, model, *values = row
    if not isinstance(name, str) or not name or not isinstance(model, int) or not 0 <= model < 12 or len(values) != 7:
        raise ValueError('invalid preset row')
    values = [model / 11, *values]
    if any(not isinstance(v, (int, float)) or not math.isfinite(v) or not 0 <= v <= 1 for v in values):
        raise ValueError('parameter outside normalized range')
    # Snapshot values are decoded from the exact float32 state bytes.
    payload = b''.join(struct.pack('<If', p['id'], v) for p, v in zip(registry, values))
    snapshot = {p['key']: struct.unpack_from('<f', payload, i * 8 + 4)[0] for i, p in enumerate(registry)}
    header = struct.pack('<IHHIIIIII', 0x534b5242, 1, 0, 56, 120, engine_hash, 8, zlib.crc32(payload), 0) + bytes(24)
    slug = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')
    if not slug or any(item['id'] == slug for item in items):
        raise ValueError('duplicate or empty preset ID')
    filename = slug + '.brkstate'
    (out / filename).write_bytes(header + payload)
    items.append({'id': slug, 'name': name, 'bank': 'BRK Factory', 'origin': 'brk', 'readOnly': True,
                  'stateFile': filename, 'parameterSnapshot': snapshot})
index = {'schema': 'brk-preset-index-v1', 'moduleId': 'design.myldy.brk-bogie', 'engineId': 'brk-bogie',
         'stateSchemaVersion': 65536, 'stateBytes': 120, 'presetCount': len(items), 'presets': items}
(out / 'index.json').write_text(json.dumps(index, indent=2, ensure_ascii=False) + '\n')
print(f'BRK_BOGIE_FACTORY_PRESETS=PASS; presets={len(items)}')
