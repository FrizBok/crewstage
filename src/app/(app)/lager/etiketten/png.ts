/*
 * Schreibt die Auflösung in eine PNG-Datei. Der Browser lässt sie weg, und ohne sie halten Programme das
 * Bild für viel größer als das Etikett.
 */

const inchPerMetre = 1 / 0.0254;
const signatureLength = 8;

export function withResolution(png: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts: Uint8Array[] = [png.subarray(0, signatureLength)];
  // Jeder Abschnitt: Länge, Name, Inhalt, Prüfsumme.
  for (let at = signatureLength; at < png.length;) {
    const end = at + view.getUint32(at) + 12;
    const name = String.fromCharCode(...png.subarray(at + 4, at + 8));
    if (name !== 'pHYs') parts.push(png.subarray(at, end));
    if (name === 'IHDR') parts.push(resolutionChunk(dpi));
    at = end;
  }
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}

function resolutionChunk(dpi: number): Uint8Array {
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  const perMetre = Math.round(dpi * inchPerMetre);
  view.setUint32(0, 9);
  chunk.set(new TextEncoder().encode('pHYs'), 4);
  view.setUint32(8, perMetre);
  view.setUint32(12, perMetre);
  // Einheit: Meter
  chunk[16] = 1;
  view.setUint32(17, checksum(chunk.subarray(4, 17)));
  return chunk;
}

/** CRC-32, wie PNG es verlangt. */
function checksum(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
