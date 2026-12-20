import { describe, expect, it } from 'vitest';
import { applyShadowLift, applyUnsharpMask, rotateRgba } from '../src/core/imageFilters.ts';

describe('imageFilters', () => {
  it('lifts shadows while preserving pure black and pure white', () => {
    const rgba = new Uint8ClampedArray([
      0, 0, 0, 255,
      64, 128, 192, 255,
      255, 255, 255, 255,
    ]);
    applyShadowLift(rgba, 'medium');
    expect(rgba[0]).toBe(0);
    expect(rgba[4]).toBeGreaterThan(64);
    expect(rgba[5]).toBeGreaterThan(128);
    expect(rgba[6]).toBeGreaterThan(192);
    expect(rgba[8]).toBe(255);
    expect(rgba[9]).toBe(255);
    expect(rgba[10]).toBe(255);
  });

  it('sharpens a step edge cleanly without NaN or out-of-range values', () => {
    const w = 8;
    const h = 8;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const val = x < 4 ? 80 : 180;
        const i = (y * w + x) * 4;
        rgba[i] = val;
        rgba[i + 1] = val;
        rgba[i + 2] = val;
        rgba[i + 3] = 255;
      }
    }
    applyUnsharpMask(rgba, w, h, 'matte');
    // Left side of edge should darken slightly; right side should brighten slightly
    const leftEdge = rgba[(4 * w + 3) * 4];
    const rightEdge = rgba[(4 * w + 4) * 4];
    expect(leftEdge).toBeLessThan(80);
    expect(rightEdge).toBeGreaterThan(180);
    for (let i = 0; i < rgba.length; i++) {
      expect(Number.isFinite(rgba[i])).toBe(true);
      expect(rgba[i]).toBeGreaterThanOrEqual(0);
      expect(rgba[i]).toBeLessThanOrEqual(255);
    }
  });

  it('rotates RGBA buffers accurately by 90, 180, and 270 degrees', () => {
    // 2x3 image: top-left pixel red, top-right green, bottom-left blue
    const src = new Uint8ClampedArray([
      255, 0, 0, 255,   0, 255, 0, 255,
      10, 10, 10, 255,  20, 20, 20, 255,
      0, 0, 255, 255,   255, 255, 0, 255,
    ]);
    const r90 = rotateRgba(src, 2, 3, 90);
    expect(r90.width).toBe(3);
    expect(r90.height).toBe(2);
    // (0,0) red -> (2,0); (0,2) blue -> (0,0)
    expect(Array.from(r90.data.subarray(0, 3))).toEqual([0, 0, 255]);
    expect(Array.from(r90.data.subarray(8, 11))).toEqual([255, 0, 0]);

    const r180 = rotateRgba(src, 2, 3, 180);
    expect(r180.width).toBe(2);
    expect(r180.height).toBe(3);
    expect(Array.from(r180.data.subarray(0, 3))).toEqual([255, 255, 0]);

    const r270 = rotateRgba(src, 2, 3, 270);
    expect(r270.width).toBe(3);
    expect(r270.height).toBe(2);
    // (1,0) green -> (0,0)
    expect(Array.from(r270.data.subarray(0, 3))).toEqual([0, 255, 0]);
  });
});
