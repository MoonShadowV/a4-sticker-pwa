import type { LayoutSettings, PrinterMode, SizePresetKey, TargetPpi } from './types.ts';

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const JOURNAL_CELL_W_MM = 50;
export const JOURNAL_CELL_H_MM = 70;
export const LOW_RES_THRESHOLD_PPI = 180;

export interface PrinterProfile {
  id: PrinterMode;
  label: string;
  shortLabel: string;
  defaultMarginMm: number;
  summary: string;
  driverTips: string[];
}

export const PRINTER_PROFILES: Record<PrinterMode, PrinterProfile> = {
  'l8168-3mm': {
    id: 'l8168-3mm',
    label: 'L8168 3mm 精准边距（推荐）',
    shortLabel: '3mm 精准',
    defaultMarginMm: 3,
    summary: '有效区 204 × 291 mm，关闭无边距 1:1 零缩放误差',
    driverTips: [
      '纸张尺寸选 A4，关闭“无边距”，缩放选 100% / 实际大小',
      '进纸口推荐后部直通进纸道，避免背胶贴纸压痕或卡纸',
      '介质类型按贴纸表面选“高级光面照片纸”或“哑光照片纸”（勿选普通纸）',
    ],
  },
  'l8168-borderless': {
    id: 'l8168-borderless',
    label: 'L8168 A4 无边距满版',
    shortLabel: '无边距满版',
    defaultMarginMm: 4.5,
    summary: '自动预留 4.5 mm 防驱动外扩安全区，避免最外圈贴纸被裁边',
    driverTips: [
      '纸张尺寸选 A4 无边距（Borderless），驱动扩展量选“最小”',
      '画布四周已自动预留 4.5mm 安全白边，外扩裁切不会吃到照片',
      '介质类型必须选支持无边距的相纸类型（普通纸无法开启无边距）',
    ],
  },
  custom: {
    id: 'custom',
    label: '自定义边距',
    shortLabel: '自定义',
    defaultMarginMm: 6,
    summary: '适合第三方打印机或需要更大手握留白的场景',
    driverTips: [
      '打印时请保持 100% / 实际大小，不要勾选“缩放至适合页面”',
      '首次打印建议先用普通 A4 白纸打 1 张，拿尺子核对 5cm 校准尺',
    ],
  },
};

export const SIZE_PRESETS: Record<
  SizePresetKey,
  { label: string; desc: string; landscapeWidthMm: number; portraitHeightMm: number; squareSizeMm: number }
> = {
  standard: {
    label: '标准留白（推荐）',
    desc: '横图宽 4.5cm · 竖图高 4.2cm · 方图 3.8cm',
    landscapeWidthMm: 45,
    portraitHeightMm: 42,
    squareSizeMm: 38,
  },
  compact: {
    label: '小巧多字（一页一整月）',
    desc: '横图宽 4.0cm · 竖图高 3.8cm · 方图 3.4cm',
    landscapeWidthMm: 40,
    portraitHeightMm: 38,
    squareSizeMm: 34,
  },
  large: {
    label: '偏大清晰',
    desc: '横图宽 4.8cm · 竖图高 4.6cm · 方图 4.2cm',
    landscapeWidthMm: 48,
    portraitHeightMm: 46,
    squareSizeMm: 42,
  },
};

export const DEFAULT_SETTINGS: LayoutSettings = {
  printerMode: 'l8168-3mm',
  targetPpi: 360,
  exportFormat: 'jpeg',
  jpegQuality: 94,
  packMode: 'maxrects',
  landscapeWidthMm: 45,
  portraitHeightMm: 42,
  squareSizeMm: 38,
  stickerBorderMm: 1.5,
  gapMm: 2,
  customMarginMm: 6,
  guideStyle: 'dashed',
  autoRotate: true,
  compactSort: true,
  showDateStamp: false,
  showRuler: false,
  sharpen: 'matte',
  shadowLift: 'mild',
};

export function getEffectiveMarginMm(settings: LayoutSettings): number {
  if (settings.printerMode === 'custom') {
    return Math.max(0, Math.min(15, settings.customMarginMm));
  }
  return PRINTER_PROFILES[settings.printerMode].defaultMarginMm;
}

export function getA4Pixels(ppi: TargetPpi): { width: number; height: number; pxPerMm: number } {
  const width = ppi === 360 ? 2976 : 2480;
  const height = ppi === 360 ? 4209 : 3508;
  return { width, height, pxPerMm: width / A4_WIDTH_MM };
}
