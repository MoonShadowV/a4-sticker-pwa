import { describe, expect, it } from 'vitest';
import {
  computeStickerMetrics,
  findFitFewerPagesAdjustment,
  packPages,
} from '../src/core/layoutEngine.ts';
import { DEFAULT_SETTINGS } from '../src/core/printerProfiles.ts';
import type { LayoutSettings, PhotoRecord } from '../src/core/types.ts';

function makePhoto(id: number, naturalW: number, naturalH: number, copies = 1): PhotoRecord {
  return {
    id: `p-${id}`,
    name: `photo_${id}.jpg`,
    file: new Blob([], { type: 'image/jpeg' }),
    thumbUrl: '',
    naturalW,
    naturalH,
    exifDate: '2026.12.20',
    customScale: 1,
    manualRotate: false,
    copies,
    order: id,
  };
}

function make28MixedPhotos(): PhotoRecord[] {
  const specs: [number, number][] = [
    [4032, 3024], [4500, 3000], [3024, 4032], [2250, 4000], [3000, 3000],
    [4032, 3024], [3024, 4032], [4500, 3000], [2250, 4000], [4032, 3024],
    [3024, 4032], [3000, 3000], [4000, 2800], [2800, 4000], [4032, 3024],
    [3024, 4032], [4500, 3000], [2250, 3800], [3000, 3000], [4032, 3024],
    [3024, 4032], [4200, 3000], [3024, 4032], [4032, 3024], [3024, 4032],
    [3000, 3000], [4032, 3024], [3024, 4032],
  ];
  return specs.map(([w, h], i) => makePhoto(i + 1, w, h));
}

function assertNoOverlapAndInBounds(
  packed: ReturnType<typeof packPages>,
  expectedTotal: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
) {
  expect(packed.totalStickers).toBe(expectedTotal);
  let count = 0;
  for (const page of packed.pages) {
    count += page.items.length;
    for (let i = 0; i < page.items.length; i++) {
      const a = page.items[i];
      expect(a.x).toBeGreaterThanOrEqual(minX - 1e-4);
      expect(a.y).toBeGreaterThanOrEqual(minY - 1e-4);
      expect(a.x + a.w).toBeLessThanOrEqual(maxX + 1e-4);
      expect(a.y + a.h).toBeLessThanOrEqual(maxY + 1e-4);
      expect(a.outerW).toBeLessThanOrEqual(50.01);
      expect(a.outerH).toBeLessThanOrEqual(70.01);

      for (let j = i + 1; j < page.items.length; j++) {
        const b = page.items[j];
        const overlapX = a.x < b.x + b.w - 1e-4 && a.x + a.w > b.x + 1e-4;
        const overlapY = a.y < b.y + b.h - 1e-4 && a.y + a.h > b.y + 1e-4;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  }
  expect(count).toBe(expectedTotal);
}

describe('layoutEngine', () => {
  it('packs 28 mixed photos inside L8168 3mm bounds with zero overlaps (maxrects)', () => {
    const photos = make28MixedPhotos();
    const settings: LayoutSettings = { ...DEFAULT_SETTINGS, printerMode: 'l8168-3mm', packMode: 'maxrects' };
    const res = packPages(photos, settings);
    assertNoOverlapAndInBounds(res, 28, 3, 207, 3, 294);
    expect(res.pages[0].utilPercent).toBeGreaterThan(70);

    // 小巧多字预设（40/38/34mm）下 28 张全部排入 1 页 A4
    const compactRes = packPages(photos, {
      ...settings,
      landscapeWidthMm: 40,
      portraitHeightMm: 38,
      squareSizeMm: 34,
    });
    assertNoOverlapAndInBounds(compactRes, 28, 3, 207, 3, 294);
    expect(compactRes.pages.length).toBe(1);
    expect(compactRes.avgUtilPercent).toBeGreaterThan(60);
  });

  it('packs 28 mixed photos inside L8168 borderless 4.5mm anti-expansion safe bounds', () => {
    const photos = make28MixedPhotos();
    const settings: LayoutSettings = {
      ...DEFAULT_SETTINGS,
      printerMode: 'l8168-borderless',
      packMode: 'maxrects',
    };
    const res = packPages(photos, settings);
    assertNoOverlapAndInBounds(res, 28, 4.5, 205.5, 4.5, 292.5);
  });

  it('packs 28 mixed photos in row-aligned shelf mode (for rotary/guillotine cutters)', () => {
    const photos = make28MixedPhotos();
    const settings: LayoutSettings = { ...DEFAULT_SETTINGS, printerMode: 'l8168-3mm', packMode: 'shelf' };
    const res = packPages(photos, settings);
    assertNoOverlapAndInBounds(res, 28, 3, 207, 3, 294);
  });

  it('packs 28 mixed photos inside generic 5mm bounds with zero overlaps', () => {
    const photos = make28MixedPhotos();
    const settings: LayoutSettings = { ...DEFAULT_SETTINGS, printerMode: 'generic-5mm', packMode: 'maxrects' };
    const res = packPages(photos, settings);
    assertNoOverlapAndInBounds(res, 28, 5, 205, 5, 292);
  });

  it('suggests a minimal resize when only 1-3 photos spill onto an extra page', () => {
    const photos = make28MixedPhotos();
    const settings: LayoutSettings = { ...DEFAULT_SETTINGS, printerMode: 'l8168-3mm', packMode: 'maxrects' };
    const initial = packPages(photos, settings);
    expect(initial.pages.length).toBe(2);
    const suggestion = findFitFewerPagesAdjustment(photos, settings);
    expect(suggestion).not.toBeNull();
    if (suggestion) {
      const fitted = packPages(photos, {
        ...settings,
        landscapeWidthMm: suggestion.landscapeWidthMm,
        portraitHeightMm: suggestion.portraitHeightMm,
        squareSizeMm: suggestion.squareSizeMm,
      });
      assertNoOverlapAndInBounds(fitted, 28, 3, 207, 3, 294);
      expect(fitted.pages.length).toBe(suggestion.targetPages);
    }
  });

  it('flags low-resolution photos below 180 PPI', () => {
    const lowRes = makePhoto(1, 200, 150);
    const highRes = makePhoto(2, 4032, 3024);
    const mLow = computeStickerMetrics(lowRes, DEFAULT_SETTINGS);
    const mHigh = computeStickerMetrics(highRes, DEFAULT_SETTINGS);
    expect(mLow.lowResWarning).toBe(true);
    expect(mLow.effectivePpi).toBeLessThan(180);
    expect(mHigh.lowResWarning).toBe(false);
    expect(mHigh.effectivePpi).toBeGreaterThan(360);
  });
});
