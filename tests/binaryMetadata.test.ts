import { describe, expect, it } from 'vitest';
import { crc32, injectJpegMetadata, injectPngMetadata } from '../src/core/binaryMetadata.ts';

function makeMinimalJpeg(): Uint8Array {
  // SOI + dummy DQT + SOS + EOI
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f,
    0xff, 0xd9,
  ]);
}

function makeMinimalPng(): Uint8Array {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  // 1x1 IHDR (len 13)
  const ihdr = [
    0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01,
    0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00,
    0x90, 0x77, 0x53, 0xde,
  ];
  const iend = [
    0x00, 0x00, 0x00, 0x00,
    0x49, 0x45, 0x4e, 0x44,
    0xae, 0x42, 0x60, 0x82,
  ];
  return new Uint8Array([...sig, ...ihdr, ...iend]);
}

describe('binaryMetadata', () => {
  it('injects exact 360 DPI JFIF APP0 and sRGB ICC APP2 into JPEG', () => {
    const out = injectJpegMetadata(makeMinimalJpeg(), 360, true);
    expect(out[0]).toBe(0xff);
    expect(out[1]).toBe(0xd8);
    // APP0 JFIF
    expect(out[2]).toBe(0xff);
    expect(out[3]).toBe(0xe0);
    expect(out[13]).toBe(1); // units = DPI
    expect((out[14] << 8) | out[15]).toBe(360);
    expect((out[16] << 8) | out[17]).toBe(360);
    // APP2 ICC_PROFILE immediately after APP0
    expect(out[20]).toBe(0xff);
    expect(out[21]).toBe(0xe2);
    const tag = String.fromCharCode(...out.subarray(24, 35));
    expect(tag).toBe('ICC_PROFILE');
  });

  it('injects exact 300 DPI JFIF APP0 into JPEG', () => {
    const out = injectJpegMetadata(makeMinimalJpeg(), 300, false);
    expect((out[14] << 8) | out[15]).toBe(300);
    expect((out[16] << 8) | out[17]).toBe(300);
  });

  it('injects valid sRGB and pHYs chunks with matching CRC32 into PNG (360 & 300 DPI)', () => {
    for (const [dpi, expectedPpm] of [
      [360, 14173],
      [300, 11811],
    ] as const) {
      const out = injectPngMetadata(makeMinimalPng(), dpi);
      const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
      let off = 8;
      let foundSrgb = false;
      let foundPhys = false;

      while (off + 12 <= out.length) {
        const len = view.getUint32(off, false);
        const type = String.fromCharCode(out[off + 4], out[off + 5], out[off + 6], out[off + 7]);
        const expectedCrc = crc32(out.subarray(off + 4, off + 8 + len));
        const actualCrc = view.getUint32(off + 8 + len, false);
        expect(actualCrc).toBe(expectedCrc);

        if (type === 'sRGB') {
          foundSrgb = true;
          expect(out[off + 8]).toBe(0);
        }
        if (type === 'pHYs') {
          foundPhys = true;
          expect(view.getUint32(off + 8, false)).toBe(expectedPpm);
          expect(view.getUint32(off + 12, false)).toBe(expectedPpm);
          expect(out[off + 16]).toBe(1);
        }
        off += 12 + len;
      }

      expect(foundSrgb).toBe(true);
      expect(foundPhys).toBe(true);
    }
  });
});
