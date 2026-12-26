// Same format as the frozen development archives.
// --- minimal ustar writer -------------------------------------------------
// engine-package-tar-domain.js parses a plain ustar stream; this writes one
// rather than shelling out to tar so the build is identical on every platform.
function tarHeader(path, size) {
  const header = new Uint8Array(512);
  const write = (text, offset, length) => {
    const bytes = new TextEncoder().encode(text);
    header.set(bytes.subarray(0, length), offset);
  };
  write(path, 0, 100);
  write("0000644\0", 100, 8);
  write("0000000\0", 108, 8);
  write("0000000\0", 116, 8);
  write(`${size.toString(8).padStart(11, "0")}\0`, 124, 12);
  write(`${(0).toString(8).padStart(11, "0")}\0`, 136, 12);
  write("        ", 148, 8);
  write("0", 156, 1);
  write("ustar\0", 257, 6);
  write("00", 263, 2);
  let checksum = 0;
  for (const byte of header) checksum += byte;
  write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148, 8);
  return header;
}

export function buildTar(files) {
  const chunks = [];
  for (const [path, bytes] of files) {
    chunks.push(tarHeader(path, bytes.byteLength));
    chunks.push(bytes);
    const padding = (512 - (bytes.byteLength % 512)) % 512;
    if (padding) chunks.push(new Uint8Array(padding));
  }
  chunks.push(new Uint8Array(1024));
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const archive = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { archive.set(chunk, offset); offset += chunk.byteLength; }
  return archive;
}
