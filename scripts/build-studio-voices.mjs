// SPDX-License-Identifier: GPL-3.0-only
// Compile the SAME performance sources into isolated constructors so the
// Studio can allocate multiple independent notes without changing legacy ABI.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { banks } from '../engines/performance/banks.mjs';
import { studioBanks } from '../engines/studio/banks.mjs';
const read = name => readFileSync(new URL('../engines/performance/' + name, import.meta.url), 'utf8');
export function studioVoices() {
  const notices = ['ChooChoo-MIT.txt', 'Strings-MIT.txt'].map(read).join('\n');
  const shared = read('voice.js');
  return '// SPDX-License-Identifier: GPL-3.0-only\n' + notices.split('\n').map(line => '// '+line).join('\n') + '\n' +
    read('../studio/acoustic.js') + '\n' +
    'globalThis.BrkVoices = Object.freeze({\n' + [...banks, ...studioBanks].map(spec =>
      spec.id + ': (()=>{\nconst spec=' + JSON.stringify(spec) + ';\n' +
      shared + '\n' + read((studioBanks.includes(spec) ? '../studio/' : '') + spec.id + '.js') + '\nreturn {spec,Voice};\n})()'
    ).join(',\n') + '\n});\n';
}
if (resolve(process.argv[1] || '') === resolve(import.meta.dirname,'build-studio-voices.mjs')) {
  writeFileSync(new URL('../web/studio/voices.js', import.meta.url), studioVoices());
}
