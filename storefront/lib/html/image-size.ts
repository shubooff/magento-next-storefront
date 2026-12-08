import "server-only";

/** An image's size in CSS pixels as a browser shows it (a JPEG's EXIF rotation applied). */
export type ImageSize = { readonly width: number; readonly height: number };

/** Not enough bytes yet to tell: read more. */
export const MORE = "more";

const ascii = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/**
 * An image's size from the first bytes of its file: PNG, GIF, JPEG (with its EXIF orientation) and
 * WebP. `MORE` when the header goes on past `bytes`, `undefined` when it is none of these or its
 * header is malformed. Nothing is decoded; only the header is read. AVIF is not read: its primary
 * image's size needs the item references and properties walked (a tile, an alpha plane or a
 * thumbnail has its own extents, and `irot` turns it), so an AVIF image keeps no size.
 */
export function imageSize(bytes: Uint8Array): ImageSize | typeof MORE | undefined {
  if (bytes.length < 12) return MORE;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // PNG: the signature, then IHDR's width and height (big-endian).
  if (view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    if (bytes.length < 24) return MORE;
    if (ascii(bytes, 12, 4) !== "IHDR") return undefined;
    return sized(view.getUint32(16), view.getUint32(20));
  }
  // GIF: the logical screen's width and height (little-endian).
  if (ascii(bytes, 0, 4) === "GIF8") {
    return sized(view.getUint16(6, true), view.getUint16(8, true));
  }
  // WebP: a RIFF container with a VP8, VP8L or VP8X chunk first.
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return webp(bytes, view);
  // JPEG: walk the markers to the first frame header.
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpeg(bytes, view);
  return undefined;
}

function sized(width: number, height: number): ImageSize | undefined {
  return width > 0 && height > 0 ? { width, height } : undefined;
}

function webp(bytes: Uint8Array, view: DataView): ImageSize | typeof MORE | undefined {
  if (bytes.length < 30) return MORE;
  const chunk = ascii(bytes, 12, 4);
  if (chunk === "VP8 ") {
    // A key frame's start code, then 14-bit width and height.
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return undefined;
    return sized(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
  }
  if (chunk === "VP8L") {
    if (bytes[20] !== 0x2f) return undefined;
    const bits = view.getUint32(21, true);
    return sized((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  if (chunk === "VP8X") {
    const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
    const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
    return sized(width, height);
  }
  return undefined;
}

/** The start-of-frame markers: C0–CF but C4 (Huffman tables), C8 (reserved) and CC (arithmetic). */
const isFrame = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

function jpeg(bytes: Uint8Array, view: DataView): ImageSize | typeof MORE | undefined {
  let at = 2;
  let rotated = false;
  for (;;) {
    if (at + 4 > bytes.length) return MORE;
    if (bytes[at] !== 0xff) return undefined;
    const marker = bytes[at + 1]!;
    // Fill bytes before a marker.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // Markers without a length: the standalone ones; an end of image or start of scan before a
    // frame header means there is none to read.
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      at += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return undefined;
    const length = view.getUint16(at + 2);
    if (length < 2) return undefined;
    if (marker === 0xe1) {
      if (at + 2 + length > bytes.length) return MORE;
      const orientation = exifOrientation(bytes, at + 4, length - 2);
      if (orientation !== undefined) rotated = orientation >= 5 && orientation <= 8;
    } else if (isFrame(marker)) {
      if (at + 9 > bytes.length) return MORE;
      const height = view.getUint16(at + 5);
      const width = view.getUint16(at + 7);
      return rotated ? sized(height, width) : sized(width, height);
    }
    at += 2 + length;
  }
}

/** The orientation tag (0x0112) of an APP1 segment's EXIF, when it has one. */
function exifOrientation(bytes: Uint8Array, start: number, length: number): number | undefined {
  if (length < 14 || ascii(bytes, start, 6) !== "Exif\0\0") return undefined;
  const tiff = start + 6;
  const end = start + length;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = ascii(bytes, tiff, 2);
  if (order !== "II" && order !== "MM") return undefined;
  const little = order === "II";
  const ifd = tiff + view.getUint32(tiff + 4, little);
  if (ifd + 2 > end) return undefined;
  const entries = view.getUint16(ifd, little);
  for (let i = 0; i < entries; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > end) return undefined;
    if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
  }
  return undefined;
}
