import { SRGB_ICC_BASE64 } from './srgbIcc.ts';

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let cachedSrgbIcc: Uint8Array | null = null;
export function getSrgbIccProfile(): Uint8Array {
  if (!cachedSrgbIcc) cachedSrgbIcc = base64ToBytes(SRGB_ICC_BASE64);
  return cachedSrgbIcc;
}

function buildJfifApp0(dpi: number): Uint8Array {
  // FF E0 + len(16) + "JFIF\0" + version(1.02) + units(1=DPI) + Xdensity + Ydensity + Xthumb(0) + Ythumb(0)
  const seg = new Uint8Array(18);
  seg[0] = 0xff;
  seg[1] = 0xe0;
  seg[2] = 0x00;
  seg[3] = 0x10;
  // "JFIF\0"
  seg[4] = 0x4a;
  seg[5] = 0x46;
  seg[6] = 0x49;
  seg[7] = 0x46;
  seg[8] = 0x00;
  seg[9] = 0x01;
  seg[10] = 0x02;
  seg[11] = 0x01; // dots per inch
  seg[12] = (dpi >> 8) & 0xff;
  seg[13] = dpi & 0xff;
  seg[14] = (dpi >> 8) & 0xff;
  seg[15] = dpi & 0xff;
  seg[16] = 0x00;
  seg[17] = 0x00;
  return seg;
}

function buildIccApp2Segments(iccProfile: Uint8Array): Uint8Array {
  // ICC_PROFILE\0 header is 12 bytes + seq(1) + total(1) = 14 bytes
  const MAX_CHUNK = 65500;
  const totalChunks = Math.ceil(iccProfile.length / MAX_CHUNK);
  const parts: Uint8Array[] = [];
  let totalLen = 0;

  for (let i = 0; i < totalChunks; i++) {
    const start = i * MAX_CHUNK;
    const end = Math.min(iccProfile.length, start + MAX_CHUNK);
    const slice = iccProfile.subarray(start, end);
    const segLen = 2 + 14 + slice.length;
    const seg = new Uint8Array(2 + segLen);
    seg[0] = 0xff;
    seg[1] = 0xe2; // APP2
    seg[2] = (segLen >> 8) & 0xff;
    seg[3] = segLen & 0xff;
    // "ICC_PROFILE\0"
    const tag = [0x49, 0x43, 0x43, 0x5f, 0x50, 0x52, 0x4f, 0x46, 0x49, 0x4c, 0x45, 0x00];
    seg.set(tag, 4);
    seg[16] = i + 1;
    seg[17] = totalChunks;
    seg.set(slice, 18);
    parts.push(seg);
    totalLen += seg.length;
  }

  const out = new Uint8Array(totalLen);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

/**
 * 给 JPEG 写入精确物理 DPI（JFIF APP0）与标准 sRGB ICC Profile（APP2），
 * 并剔除原有 JFIF / ICC 段以免冲突。
 */
export function injectJpegMetadata(
  jpegBytes: Uint8Array,
  dpi: number,
  embedSrgbIcc = true
): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    throw new Error('无效的 JPEG 数据：缺少 SOI 标记');
  }

  const app0 = buildJfifApp0(Math.round(dpi));
  const iccSegs = embedSrgbIcc ? buildIccApp2Segments(getSrgbIccProfile()) : new Uint8Array(0);

  // Skip any existing leading JFIF APP0 or ICC APP2 segments
  const restSegments: Uint8Array[] = [];
  let offset = 2;
  while (offset + 4 <= jpegBytes.length) {
    if (jpegBytes[offset] !== 0xff) break;
    const marker = jpegBytes[offset + 1];
    // Start of Scan (FF DA) or EOI: copy rest verbatim
    if (marker === 0xda || marker === 0xd9) {
      restSegments.push(jpegBytes.subarray(offset));
      offset = jpegBytes.length;
      break;
    }
    const segLen = (jpegBytes[offset + 2] << 8) | jpegBytes[offset + 3];
    const segEnd = offset + 2 + segLen;
    if (segLen < 2 || segEnd > jpegBytes.length) {
      restSegments.push(jpegBytes.subarray(offset));
      offset = jpegBytes.length;
      break;
    }

    // Check if existing JFIF APP0
    const isJfif =
      marker === 0xe0 &&
      segLen >= 7 &&
      jpegBytes[offset + 4] === 0x4a &&
      jpegBytes[offset + 5] === 0x46 &&
      jpegBytes[offset + 6] === 0x49 &&
      jpegBytes[offset + 7] === 0x46 &&
      jpegBytes[offset + 8] === 0x00;

    // Check if existing ICC APP2
    const isIcc =
      embedSrgbIcc &&
      marker === 0xe2 &&
      segLen >= 16 &&
      jpegBytes[offset + 4] === 0x49 &&
      jpegBytes[offset + 5] === 0x43 &&
      jpegBytes[offset + 6] === 0x43 &&
      jpegBytes[offset + 7] === 0x5f;

    if (!isJfif && !isIcc) {
      restSegments.push(jpegBytes.subarray(offset, segEnd));
    }
    offset = segEnd;
  }

  if (offset < jpegBytes.length) {
    restSegments.push(jpegBytes.subarray(offset));
  }

  let total = 2 + app0.length + iccSegs.length;
  for (const r of restSegments) total += r.length;

  const out = new Uint8Array(total);
  let pos = 0;
  out[pos++] = 0xff;
  out[pos++] = 0xd8;
  out.set(app0, pos);
  pos += app0.length;
  if (iccSegs.length > 0) {
    out.set(iccSegs, pos);
    pos += iccSegs.length;
  }
  for (const r of restSegments) {
    out.set(r, pos);
    pos += r.length;
  }
  return out;
}

const CRC32_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[n] = c >>> 0;
}

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

/**
 * 给 PNG 注入 sRGB chunk（感知意图 0）与 pHYs chunk（精确物理 DPI -> px/meter）。
 */
export function injectPngMetadata(pngBytes: Uint8Array, dpi: number): Uint8Array {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (pngBytes.length < 33 || sig.some((b, i) => pngBytes[i] !== b)) {
    throw new Error('无效的 PNG 数据：缺少文件签名');
  }

  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  const ihdrLen = view.getUint32(8, false);
  const afterIhdr = 8 + 12 + ihdrLen;

  const srgbChunk = makePngChunk('sRGB', new Uint8Array([0]));
  const pxPerMeter = Math.round(dpi / 0.0254);
  const physData = new Uint8Array(9);
  const physView = new DataView(physData.buffer);
  physView.setUint32(0, pxPerMeter, false);
  physView.setUint32(4, pxPerMeter, false);
  physData[8] = 1; // meter
  const physChunk = makePngChunk('pHYs', physData);

  // Strip any existing sRGB or pHYs chunks before IDAT
  const restParts: Uint8Array[] = [];
  let offset = afterIhdr;
  while (offset + 12 <= pngBytes.length) {
    const chunkLen = view.getUint32(offset, false);
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    const chunkEnd = offset + 12 + chunkLen;
    if (chunkEnd > pngBytes.length) {
      restParts.push(pngBytes.subarray(offset));
      offset = pngBytes.length;
      break;
    }
    if (type !== 'pHYs' && type !== 'sRGB') {
      restParts.push(pngBytes.subarray(offset, chunkEnd));
    }
    offset = chunkEnd;
  }

  let total = afterIhdr + srgbChunk.length + physChunk.length;
  for (const r of restParts) total += r.length;

  const out = new Uint8Array(total);
  let pos = 0;
  out.set(pngBytes.subarray(0, afterIhdr), pos);
  pos += afterIhdr;
  out.set(srgbChunk, pos);
  pos += srgbChunk.length;
  out.set(physChunk, pos);
  pos += physChunk.length;
  for (const r of restParts) {
    out.set(r, pos);
    pos += r.length;
  }
  return out;
}
