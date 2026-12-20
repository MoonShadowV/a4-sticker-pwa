import type { GuideStyle, ShadowLiftLevel, SharpenLevel } from './types.ts';

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return v + 0.5 | 0;
}

/**
 * 针对哑光贴纸吸墨偏暗的平滑暗部微提亮曲线，严格保留纯白 (255,255,255) 不偏色。
 */
export function applyShadowLift(rgba: Uint8ClampedArray, level: ShadowLiftLevel): void {
  if (level === 'none') return;
  const gamma = level === 'mild' ? 0.92 : 0.85;
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    lut[i] = clampByte(Math.pow(t, gamma) * 255);
  }
  lut[0] = 0;
  lut[255] = 255;

  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = lut[rgba[i]];
    rgba[i + 1] = lut[rgba[i + 1]];
    rgba[i + 2] = lut[rgba[i + 2]];
  }
}

/**
 * 分离式高斯模糊 + 克制型 Unsharp Mask 打印输出锐化。
 */
export function applyUnsharpMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  level: SharpenLevel
): void {
  if (level === 'none' || width < 3 || height < 3) return;
  const amount = level === 'glossy' ? 0.35 : 0.6;
  const threshold = level === 'glossy' ? 3 : 2;
  // 3-tap binomial [0.25, 0.5, 0.25] for glossy; 5-tap Gaussian [1,4,6,4,1]/16 for matte
  const useWide = level === 'matte';

  const len = width * height * 4;
  const temp = new Float32Array(len);
  const blurred = new Float32Array(len);

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x * 4;
      if (useWide) {
        const xm2 = Math.max(0, x - 2) * 4 + rowOff;
        const xm1 = Math.max(0, x - 1) * 4 + rowOff;
        const xp1 = Math.min(width - 1, x + 1) * 4 + rowOff;
        const xp2 = Math.min(width - 1, x + 2) * 4 + rowOff;
        for (let c = 0; c < 3; c++) {
          temp[idx + c] =
            (rgba[xm2 + c] + 4 * rgba[xm1 + c] + 6 * rgba[idx + c] + 4 * rgba[xp1 + c] + rgba[xp2 + c]) /
            16;
        }
      } else {
        const xm1 = Math.max(0, x - 1) * 4 + rowOff;
        const xp1 = Math.min(width - 1, x + 1) * 4 + rowOff;
        for (let c = 0; c < 3; c++) {
          temp[idx + c] = 0.25 * rgba[xm1 + c] + 0.5 * rgba[idx + c] + 0.25 * rgba[xp1 + c];
        }
      }
      temp[idx + 3] = rgba[idx + 3];
    }
  }

  // Vertical pass
  const stride = width * 4;
  for (let y = 0; y < height; y++) {
    const ym2 = Math.max(0, y - 2) * stride;
    const ym1 = Math.max(0, y - 1) * stride;
    const y0 = y * stride;
    const yp1 = Math.min(height - 1, y + 1) * stride;
    const yp2 = Math.min(height - 1, y + 2) * stride;
    for (let x = 0; x < width; x++) {
      const ox = x * 4;
      const idx = y0 + ox;
      for (let c = 0; c < 3; c++) {
        if (useWide) {
          blurred[idx + c] =
            (temp[ym2 + ox + c] +
              4 * temp[ym1 + ox + c] +
              6 * temp[idx + c] +
              4 * temp[yp1 + ox + c] +
              temp[yp2 + ox + c]) /
            16;
        } else {
          blurred[idx + c] = 0.25 * temp[ym1 + ox + c] + 0.5 * temp[idx + c] + 0.25 * temp[yp1 + ox + c];
        }
      }
    }
  }

  for (let i = 0; i < len; i += 4) {
    for (let c = 0; c < 3; c++) {
      const orig = rgba[i + c];
      const diff = orig - blurred[i + c];
      if (Math.abs(diff) >= threshold) {
        rgba[i + c] = clampByte(orig + diff * amount);
      }
    }
  }
}

export function rotateRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  deg: 0 | 90 | 180 | 270
): { data: Uint8ClampedArray; width: number; height: number } {
  if (deg === 0) {
    return { data: src, width, height };
  }

  if (deg === 180) {
    const out = new Uint8ClampedArray(width * height * 4);
    const total = width * height;
    for (let i = 0; i < total; i++) {
      const s = i * 4;
      const d = (total - 1 - i) * 4;
      out[d] = src[s];
      out[d + 1] = src[s + 1];
      out[d + 2] = src[s + 2];
      out[d + 3] = src[s + 3];
    }
    return { data: out, width, height };
  }

  const outW = height;
  const outH = width;
  const out = new Uint8ClampedArray(outW * outH * 4);

  if (deg === 90) {
    // Clockwise 90 deg: (x, y) -> (height - 1 - y, x)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const s = (y * width + x) * 4;
        const dx = height - 1 - y;
        const dy = x;
        const d = (dy * outW + dx) * 4;
        out[d] = src[s];
        out[d + 1] = src[s + 1];
        out[d + 2] = src[s + 2];
        out[d + 3] = src[s + 3];
      }
    }
  } else {
    // Clockwise 270 deg (CCW 90): (x, y) -> (y, width - 1 - x)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const s = (y * width + x) * 4;
        const dx = y;
        const dy = width - 1 - x;
        const d = (dy * outW + dx) * 4;
        out[d] = src[s];
        out[d + 1] = src[s + 1];
        out[d + 2] = src[s + 2];
        out[d + 3] = src[s + 3];
      }
    }
  }

  return { data: out, width: outW, height: outH };
}

// 极简 5×7 点阵数字与点号字库，用于在贴纸白边印极小拍摄日期
const TINY_FONT_5X7: Record<string, number[]> = {
  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  '2': [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  '3': [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  '6': [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  '.': [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  '-': [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  ' ': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
};

function setPixelSafe(
  page: Uint8ClampedArray,
  pageW: number,
  pageH: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number
): void {
  if (x < 0 || y < 0 || x >= pageW || y >= pageH) return;
  const idx = (y * pageW + x) * 4;
  page[idx] = r;
  page[idx + 1] = g;
  page[idx + 2] = b;
  page[idx + 3] = 255;
}

function drawBitmapText(
  page: Uint8ClampedArray,
  pageW: number,
  pageH: number,
  text: string,
  startX: number,
  startY: number,
  scale: number,
  r: number,
  g: number,
  b: number
): void {
  let cursorX = startX;
  for (let i = 0; i < text.length; i++) {
    const glyph = TINY_FONT_5X7[text[i]];
    if (glyph) {
      for (let row = 0; row < 7; row++) {
        const bits = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (bits & (1 << (4 - col))) {
            for (let sy = 0; sy < scale; sy++) {
              for (let sx = 0; sx < scale; sx++) {
                setPixelSafe(page, pageW, pageH, cursorX + col * scale + sx, startY + row * scale + sy, r, g, b);
              }
            }
          }
        }
      }
    }
    cursorX += 6 * scale;
  }
}

export function drawGuideRect(
  page: Uint8ClampedArray,
  pageW: number,
  pageH: number,
  x: number,
  y: number,
  w: number,
  h: number,
  guideStyle: GuideStyle,
  pxPerMm: number
): void {
  if (guideStyle === 'none') return;
  const thickness = Math.max(1, Math.round(0.2 * pxPerMm));
  const shade = guideStyle === 'dashed' ? 182 : 145;

  const drawH = (x0: number, x1: number, yy: number) => {
    for (let t = 0; t < thickness; t++) {
      for (let xx = x0; xx <= x1; xx++) {
        setPixelSafe(page, pageW, pageH, xx, yy + t, shade, shade, shade);
      }
    }
  };
  const drawV = (xx: number, y0: number, y1: number) => {
    for (let t = 0; t < thickness; t++) {
      for (let yy = y0; yy <= y1; yy++) {
        setPixelSafe(page, pageW, pageH, xx + t, yy, shade, shade, shade);
      }
    }
  };

  if (guideStyle === 'dashed') {
    const dash = Math.max(4, Math.round(2.0 * pxPerMm));
    const gap = Math.max(3, Math.round(1.5 * pxPerMm));
    const step = dash + gap;

    for (let xx = x; xx < x + w; xx += step) {
      const end = Math.min(x + w - 1, xx + dash - 1);
      drawH(xx, end, y);
      drawH(xx, end, y + h - thickness);
    }
    for (let yy = y; yy < y + h; yy += step) {
      const end = Math.min(y + h - 1, yy + dash - 1);
      drawV(x, yy, end);
      drawV(x + w - thickness, yy, end);
    }
  } else if (guideStyle === 'corners') {
    const len = Math.max(6, Math.round(2.2 * pxPerMm));
    // TL
    drawH(x, x + len, y);
    drawV(x, y, y + len);
    // TR
    drawH(x + w - 1 - len, x + w - 1, y);
    drawV(x + w - thickness, y, y + len);
    // BL
    drawH(x, x + len, y + h - thickness);
    drawV(x, y + h - 1 - len, y + h - 1);
    // BR
    drawH(x + w - 1 - len, x + w - 1, y + h - thickness);
    drawV(x + w - thickness, y + h - 1 - len, y + h - 1);
  }
}

export function drawCalibrationRuler(
  page: Uint8ClampedArray,
  pageW: number,
  pageH: number,
  pxPerMm: number
): void {
  const x = Math.round(3 * pxPerMm);
  const y = Math.round(1.0 * pxPerMm);
  const w = Math.round(50 * pxPerMm);
  const h = Math.max(4, Math.round(1.4 * pxPerMm));
  const thickness = Math.max(1, Math.round(0.2 * pxPerMm));
  const shade = 110;

  for (let t = 0; t < thickness; t++) {
    for (let xx = x; xx < x + w; xx++) {
      setPixelSafe(page, pageW, pageH, xx, y + h + t, shade, shade, shade);
    }
    for (let yy = y; yy <= y + h; yy++) {
      setPixelSafe(page, pageW, pageH, x + t, yy, shade, shade, shade);
      setPixelSafe(page, pageW, pageH, x + w - t, yy, shade, shade, shade);
    }
  }
}

export interface BlitStickerOptions {
  page: Uint8ClampedArray;
  pageW: number;
  pageH: number;
  photoRgba: Uint8ClampedArray;
  photoW: number;
  photoH: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  guideStyle: GuideStyle;
  pxPerMm: number;
  dateStamp?: string | null;
}

export function blitStickerToPage(opts: BlitStickerOptions): void {
  const { page, pageW, pageH, photoRgba, photoW, photoH, boxX, boxY, boxW, boxH, guideStyle, pxPerMm, dateStamp } = opts;

  // 居中贴入照片（四周留白即贴纸白边）
  const dstX = boxX + Math.round((boxW - photoW) / 2);
  const dstY = boxY + Math.round((boxH - photoH) / 2);

  for (let sy = 0; sy < photoH; sy++) {
    const py = dstY + sy;
    if (py < 0 || py >= pageH) continue;
    const rowSrcStart = sy * photoW * 4;
    const rowDstStart = (py * pageW + dstX) * 4;

    const minSx = Math.max(0, -dstX);
    const maxSx = Math.min(photoW, pageW - dstX);
    for (let sx = minSx; sx < maxSx; sx++) {
      const s = rowSrcStart + sx * 4;
      const d = rowDstStart + sx * 4;
      // 合成到纯白底（处理 PNG 透明通道）
      const alpha = photoRgba[s + 3] / 255;
      if (alpha >= 0.999) {
        page[d] = photoRgba[s];
        page[d + 1] = photoRgba[s + 1];
        page[d + 2] = photoRgba[s + 2];
        page[d + 3] = 255;
      } else {
        const inv = 1 - alpha;
        page[d] = clampByte(photoRgba[s] * alpha + 255 * inv);
        page[d + 1] = clampByte(photoRgba[s + 1] * alpha + 255 * inv);
        page[d + 2] = clampByte(photoRgba[s + 2] * alpha + 255 * inv);
        page[d + 3] = 255;
      }
    }
  }

  // 可选：在贴纸底边右侧空白区或照片右下角加极淡拍摄日期（仅 0.7mm 高度左右）
  if (dateStamp) {
    const scale = Math.max(1, Math.round(0.16 * pxPerMm));
    const textW = dateStamp.length * 6 * scale;
    const textH = 7 * scale;
    const tx = boxX + boxW - textW - Math.round(1.6 * pxPerMm);
    const ty = boxY + boxH - textH - Math.round(1.0 * pxPerMm);
    // 淡淡白底条确保可读
    for (let y = ty - 1; y < ty + textH + 1; y++) {
      for (let x = tx - 2; x < tx + textW + 2; x++) {
        if (x >= boxX && x < boxX + boxW && y >= boxY && y < boxY + boxH) {
          setPixelSafe(page, pageW, pageH, x, y, 255, 255, 255);
        }
      }
    }
    drawBitmapText(page, pageW, pageH, dateStamp, tx, ty, scale, 118, 108, 96);
  }

  drawGuideRect(page, pageW, pageH, boxX, boxY, boxW, boxH, guideStyle, pxPerMm);
}
