import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  LOW_RES_THRESHOLD_PPI,
  getEffectiveMarginMm,
} from './printerProfiles.ts';
import type {
  FitAdjustment,
  LayoutSettings,
  Orientation,
  PackedPage,
  PackedResult,
  PhotoRecord,
  PlacedSticker,
  StickerMetrics,
} from './types.ts';

const EPS = 1e-6;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PlacedRect extends Rect {
  rotated: boolean;
}

export class MaxRectsBin {
  private freeRects: Rect[];

  constructor(width: number, height: number) {
    this.freeRects = [{ x: 0, y: 0, w: width, h: height }];
  }

  insert(w: number, h: number, allowRotate: boolean): PlacedRect | null {
    let best: PlacedRect | null = null;
    let bestShort = Infinity;
    let bestLong = Infinity;

    const tryCandidate = (r: Rect, cw: number, ch: number, rotated: boolean) => {
      if (r.w + EPS < cw || r.h + EPS < ch) return;
      const remW = Math.max(0, r.w - cw);
      const remH = Math.max(0, r.h - ch);
      const shortSide = Math.min(remW, remH);
      const longSide = Math.max(remW, remH);

      const isBetter =
        !best ||
        shortSide < bestShort - EPS ||
        (Math.abs(shortSide - bestShort) <= EPS &&
          (longSide < bestLong - EPS ||
            (Math.abs(longSide - bestLong) <= EPS &&
              (r.y < best.y - EPS || (Math.abs(r.y - best.y) <= EPS && r.x < best.x)))));

      if (isBetter) {
        best = { x: r.x, y: r.y, w: cw, h: ch, rotated };
        bestShort = shortSide;
        bestLong = longSide;
      }
    };

    for (let i = 0; i < this.freeRects.length; i++) {
      const r = this.freeRects[i];
      tryCandidate(r, w, h, false);
      if (allowRotate && Math.abs(w - h) > 0.5) {
        tryCandidate(r, h, w, true);
      }
    }

    if (!best) return null;

    const nextFree: Rect[] = [];
    for (let i = 0; i < this.freeRects.length; i++) {
      const split = this.splitFreeNode(this.freeRects[i], best);
      for (let j = 0; j < split.length; j++) {
        nextFree.push(split[j]);
      }
    }
    this.freeRects = this.pruneFreeList(nextFree);
    return best;
  }

  private splitFreeNode(freeNode: Rect, usedNode: Rect): Rect[] {
    if (
      usedNode.x >= freeNode.x + freeNode.w - EPS ||
      usedNode.x + usedNode.w <= freeNode.x + EPS ||
      usedNode.y >= freeNode.y + freeNode.h - EPS ||
      usedNode.y + usedNode.h <= freeNode.y + EPS
    ) {
      return [freeNode];
    }

    const out: Rect[] = [];
    if (usedNode.y > freeNode.y + EPS && usedNode.y < freeNode.y + freeNode.h - EPS) {
      out.push({ x: freeNode.x, y: freeNode.y, w: freeNode.w, h: usedNode.y - freeNode.y });
    }
    if (usedNode.y + usedNode.h < freeNode.y + freeNode.h - EPS) {
      out.push({
        x: freeNode.x,
        y: usedNode.y + usedNode.h,
        w: freeNode.w,
        h: freeNode.y + freeNode.h - (usedNode.y + usedNode.h),
      });
    }
    if (usedNode.x > freeNode.x + EPS && usedNode.x < freeNode.x + freeNode.w - EPS) {
      out.push({ x: freeNode.x, y: freeNode.y, w: usedNode.x - freeNode.x, h: freeNode.h });
    }
    if (usedNode.x + usedNode.w < freeNode.x + freeNode.w - EPS) {
      out.push({
        x: usedNode.x + usedNode.w,
        y: freeNode.y,
        w: freeNode.x + freeNode.w - (usedNode.x + usedNode.w),
        h: freeNode.h,
      });
    }
    return out.filter((r) => r.w > 0.1 && r.h > 0.1);
  }

  private pruneFreeList(list: Rect[]): Rect[] {
    const keep = new Array<boolean>(list.length).fill(true);
    for (let i = 0; i < list.length; i++) {
      if (!keep[i]) continue;
      for (let j = i + 1; j < list.length; j++) {
        if (!keep[j]) continue;
        if (this.isContainedIn(list[i], list[j])) {
          keep[i] = false;
          break;
        }
        if (this.isContainedIn(list[j], list[i])) {
          keep[j] = false;
        }
      }
    }
    return list.filter((_, idx) => keep[idx]);
  }

  private isContainedIn(a: Rect, b: Rect): boolean {
    return (
      a.x >= b.x - EPS &&
      a.y >= b.y - EPS &&
      a.x + a.w <= b.x + b.w + EPS &&
      a.y + a.h <= b.y + b.h + EPS
    );
  }
}

export function computeStickerMetrics(
  photo: Pick<PhotoRecord, 'naturalW' | 'naturalH' | 'manualRotate' | 'customScale'>,
  settings: LayoutSettings
): StickerMetrics {
  const safeW = Math.max(1, photo.naturalW);
  const safeH = Math.max(1, photo.naturalH);
  const effW = photo.manualRotate ? safeH : safeW;
  const effH = photo.manualRotate ? safeW : safeH;
  const effRatio = effW / effH;

  let orientation: Orientation = 'square';
  if (effRatio > 1.08) orientation = 'landscape';
  else if (effRatio < 0.92) orientation = 'portrait';

  let imgW: number;
  let imgH: number;

  if (orientation === 'landscape') {
    imgW = settings.landscapeWidthMm;
    imgH = imgW / effRatio;
    if (imgH > 68) {
      imgH = 68;
      imgW = imgH * effRatio;
    }
  } else if (orientation === 'portrait') {
    imgH = settings.portraitHeightMm;
    imgW = imgH * effRatio;
    if (imgW > 48) {
      imgW = 48;
      imgH = imgW / effRatio;
    }
  } else {
    if (effRatio >= 1) {
      imgW = settings.squareSizeMm;
      imgH = imgW / effRatio;
    } else {
      imgH = settings.squareSizeMm;
      imgW = imgH * effRatio;
    }
  }

  imgW *= photo.customScale;
  imgH *= photo.customScale;

  const border = settings.stickerBorderMm;
  const outerW = imgW + 2 * border;
  const outerH = imgH + 2 * border;

  const rawImgW = photo.manualRotate ? imgH : imgW;
  const rawImgH = photo.manualRotate ? imgW : imgH;

  const ppiX = safeW / (rawImgW / 25.4);
  const ppiY = safeH / (rawImgH / 25.4);
  const effectivePpi = Math.round(Math.min(ppiX, ppiY));

  return {
    orientation,
    effRatio,
    imgW,
    imgH,
    rawImgW,
    rawImgH,
    outerW,
    outerH,
    effectivePpi,
    lowResWarning: effectivePpi < LOW_RES_THRESHOLD_PPI,
  };
}

interface PackInstance {
  photo: PhotoRecord;
  copyIndex: number;
  orientation: Orientation;
  imgW: number;
  imgH: number;
  rawImgW: number;
  rawImgH: number;
  outerW: number;
  outerH: number;
  effectivePpi: number;
  lowResWarning: boolean;
}

function buildInstances(
  photos: PhotoRecord[],
  settings: LayoutSettings,
  usableW: number,
  usableH: number
): PackInstance[] {
  const instances: PackInstance[] = [];
  for (const photo of photos) {
    const m = computeStickerMetrics(photo, settings);
    let { outerW, outerH, rawImgW, rawImgH, imgW, imgH, effectivePpi } = m;

    const fitsNormal = outerW <= usableW + EPS && outerH <= usableH + EPS;
    const fitsRotated =
      settings.autoRotate && outerH <= usableW + EPS && outerW <= usableH + EPS;

    if (!fitsNormal && !fitsRotated) {
      const sNormal = Math.min(usableW / outerW, usableH / outerH);
      const sRot = settings.autoRotate ? Math.min(usableW / outerH, usableH / outerW) : 0;
      const clamp = Math.max(sNormal, sRot);
      outerW *= clamp;
      outerH *= clamp;
      rawImgW *= clamp;
      rawImgH *= clamp;
      imgW *= clamp;
      imgH *= clamp;
      effectivePpi = Math.round(
        Math.min(photo.naturalW / (rawImgW / 25.4), photo.naturalH / (rawImgH / 25.4))
      );
    }

    const copies = Math.max(1, photo.copies || 1);
    for (let c = 0; c < copies; c++) {
      instances.push({
        photo,
        copyIndex: c,
        orientation: m.orientation,
        imgW,
        imgH,
        rawImgW,
        rawImgH,
        outerW,
        outerH,
        effectivePpi,
        lowResWarning: effectivePpi < LOW_RES_THRESHOLD_PPI,
      });
    }
  }
  return instances;
}

function toPlacedSticker(
  inst: PackInstance,
  margin: number,
  localX: number,
  localY: number,
  rotated: boolean
): PlacedSticker {
  const w = rotated ? inst.outerH : inst.outerW;
  const h = rotated ? inst.outerW : inst.outerH;
  const totalRotDeg = (((inst.photo.manualRotate ? 90 : 0) + (rotated ? 90 : 0)) % 360) as
    | 0
    | 90
    | 180
    | 270;

  return {
    ...inst,
    x: margin + localX,
    y: margin + localY,
    w,
    h,
    rotated,
    totalRotDeg,
  };
}

function packMaxRects(
  instances: PackInstance[],
  settings: LayoutSettings,
  margin: number,
  usableW: number,
  usableH: number
): PlacedSticker[][] {
  const gap = settings.gapMm;
  const sorted = settings.compactSort
    ? [...instances].sort((a, b) => {
        const diff = Math.max(b.outerW, b.outerH) - Math.max(a.outerW, a.outerH);
        if (Math.abs(diff) > 0.2) return diff;
        return b.outerW * b.outerH - a.outerW * a.outerH;
      })
    : instances;

  const binW = usableW + gap;
  const binH = usableH + gap;
  const bins: MaxRectsBin[] = [];
  const pages: PlacedSticker[][] = [];

  for (const inst of sorted) {
    const pw = inst.outerW + gap;
    const ph = inst.outerH + gap;

    let placed: PlacedRect | null = null;
    let targetIdx = -1;

    for (let b = 0; b < bins.length; b++) {
      const res = bins[b].insert(pw, ph, settings.autoRotate);
      if (res) {
        placed = res;
        targetIdx = b;
        break;
      }
    }

    if (!placed) {
      const newBin = new MaxRectsBin(binW, binH);
      placed = newBin.insert(pw, ph, settings.autoRotate);
      bins.push(newBin);
      targetIdx = bins.length - 1;
      pages.push([]);
    }

    if (placed) {
      pages[targetIdx].push(toPlacedSticker(inst, margin, placed.x, placed.y, placed.rotated));
    }
  }

  return pages;
}

/**
 * 齐行排布（适合裁纸刀/滚刀通刀切）：每行底边齐平，便于直切整行。
 */
function packShelf(
  instances: PackInstance[],
  settings: LayoutSettings,
  margin: number,
  usableW: number,
  usableH: number
): PlacedSticker[][] {
  const gap = settings.gapMm;

  // 若允许自动旋转，则统一尝试让高度略矮或尽量减少行高波动
  const oriented = instances.map((inst) => {
    let rotated = false;
    if (settings.autoRotate && inst.outerH > inst.outerW && inst.outerH <= usableW + EPS) {
      // 尽量让横置贴纸进同一行，减少行高浪费，便于裁纸刀切出整齐长条
      rotated = true;
    }
    const w = rotated ? inst.outerH : inst.outerW;
    const h = rotated ? inst.outerW : inst.outerH;
    // 确保不会因旋转超过行宽
    if (w > usableW + EPS && inst.outerW <= usableW + EPS) {
      return { inst, rotated: false, w: inst.outerW, h: inst.outerH };
    }
    return { inst, rotated, w, h };
  });

  const sorted = settings.compactSort
    ? [...oriented].sort((a, b) => {
        const hd = b.h - a.h;
        if (Math.abs(hd) > 0.3) return hd;
        return b.w - a.w;
      })
    : oriented;

  const pages: PlacedSticker[][] = [];
  let currentPage: PlacedSticker[] = [];
  let curX = 0;
  let curY = 0;
  let rowH = 0;

  const pushNewPage = () => {
    if (currentPage.length > 0) pages.push(currentPage);
    currentPage = [];
    curX = 0;
    curY = 0;
    rowH = 0;
  };

  for (const entry of sorted) {
    let { rotated, w, h } = entry;
    const { inst } = entry;

    // 换行检查
    if (curX > EPS && curX + w > usableW + EPS) {
      curY += rowH + gap;
      curX = 0;
      rowH = 0;
    }

    // 换页检查
    if (curY > EPS && curY + h > usableH + EPS) {
      pushNewPage();
    }

    // 若极端情况下不换行仍放不下（例如竖向高度超了），尝试旋转
    if (curY + h > usableH + EPS && settings.autoRotate && inst.outerW <= usableH + EPS) {
      rotated = !rotated;
      w = rotated ? inst.outerH : inst.outerW;
      h = rotated ? inst.outerW : inst.outerH;
    }

    currentPage.push(toPlacedSticker(inst, margin, curX, curY, rotated));
    curX += w + gap;
    rowH = Math.max(rowH, h);
  }

  if (currentPage.length > 0) pages.push(currentPage);
  return pages;
}

export function packPages(photos: PhotoRecord[], settings: LayoutSettings): PackedResult {
  const marginMm = getEffectiveMarginMm(settings);
  const usableW = Math.max(20, A4_WIDTH_MM - 2 * marginMm);
  const usableH = Math.max(20, A4_HEIGHT_MM - 2 * marginMm);

  if (photos.length === 0) {
    return {
      pages: [],
      totalStickers: 0,
      avgUtilPercent: 0,
      marginMm,
      usableW,
      usableH,
      lowResCount: 0,
    };
  }

  const instances = buildInstances(photos, settings, usableW, usableH);
  const rawPages =
    settings.packMode === 'shelf'
      ? packShelf(instances, settings, marginMm, usableW, usableH)
      : packMaxRects(instances, settings, marginMm, usableW, usableH);

  const usableArea = usableW * usableH;
  const pages: PackedPage[] = rawPages.map((items, idx) => {
    const usedArea = items.reduce((sum, it) => sum + it.w * it.h, 0);
    const utilPercent =
      usableArea > 0 ? Math.min(100, Math.round((usedArea / usableArea) * 100)) : 0;
    return { pageNum: idx + 1, items, utilPercent };
  });

  const avgUtilPercent =
    pages.length > 0
      ? Math.round(pages.reduce((s, p) => s + p.utilPercent, 0) / pages.length)
      : 0;

  const lowResCount = instances.filter((it) => it.lowResWarning).length;

  return {
    pages,
    totalStickers: instances.length,
    avgUtilPercent,
    marginMm,
    usableW,
    usableH,
    lowResCount,
  };
}

/**
 * 当最后一页仅溢出 1～3 张照片时，自动寻找最大可用的整数毫米微缩尺寸，
 * 以便用户一键把所有照片刚好塞进上一页，节省一张 A4 贴纸。
 */
export function findFitFewerPagesAdjustment(
  photos: PhotoRecord[],
  settings: LayoutSettings
): FitAdjustment | null {
  const current = packPages(photos, settings);
  if (current.pages.length < 2) return null;

  const overflowCount = current.pages[current.pages.length - 1].items.length;
  if (overflowCount < 1 || overflowCount > 3) return null;

  const targetPages = current.pages.length - 1;

  for (let factor = 0.98; factor >= 0.72 - EPS; factor -= 0.02) {
    const landscapeWidthMm = Math.max(25, Math.round(settings.landscapeWidthMm * factor));
    const portraitHeightMm = Math.max(25, Math.round(settings.portraitHeightMm * factor));
    const squareSizeMm = Math.max(25, Math.round(settings.squareSizeMm * factor));

    if (
      landscapeWidthMm === settings.landscapeWidthMm &&
      portraitHeightMm === settings.portraitHeightMm &&
      squareSizeMm === settings.squareSizeMm
    ) {
      continue;
    }

    const trial = packPages(photos, {
      ...settings,
      landscapeWidthMm,
      portraitHeightMm,
      squareSizeMm,
    });
    if (trial.pages.length <= targetPages) {
      return {
        landscapeWidthMm,
        portraitHeightMm,
        squareSizeMm,
        targetPages: trial.pages.length,
        overflowCount,
      };
    }
  }

  return null;
}
