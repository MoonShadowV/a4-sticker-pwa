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
    label: '爱普生 L8168 / L8160（3mm 精准）',
    shortLabel: '3mm 精准',
    defaultMarginMm: 3,
    summary: '尺寸 1:1 严格准确，关闭无边距打印，纸张利用率高',
    driverTips: [
      '纸张尺寸选 A4，关闭“无边距”，缩放选 100% / 实际大小',
      '背胶贴纸优先走后部直通进纸口，避免滚轮压痕或卡纸',
      '纸张类型按贴纸表面选“光面照片纸”或“哑光照片纸”（勿选普通纸）',
    ],
  },
  'l8168-borderless': {
    id: 'l8168-borderless',
    label: '爱普生 L8168 / L8160（A4 无边距）',
    shortLabel: 'A4 无边距',
    defaultMarginMm: 4.5,
    summary: '四周自动预留 4.5mm 防外扩安全边，避免最外圈被裁掉',
    driverTips: [
      '纸张尺寸选 A4 无边距，驱动扩展量选“最小”',
      '边缘已自动留出安全区，无边距轻微放大不会切到照片',
      '纸张类型需选支持无边距的相纸类型（普通纸无法开启无边距）',
    ],
  },
  'generic-5mm': {
    id: 'generic-5mm',
    label: '通用 A4 照片机（5mm 边距）',
    shortLabel: '通用 5mm',
    defaultMarginMm: 5,
    summary: '兼容大多数家用喷墨 / 激光打印机，稳妥不吃边',
    driverTips: [
      '打印时选择 A4 纸张、缩放 100% / 实际大小（关闭“适应纸张”）',
      '纸张类型按材质选照片纸或厚纸，画质选“高”',
      '首次打印建议先用普通 A4 白纸试打 1 张核对尺寸',
    ],
  },
  custom: {
    id: 'custom',
    label: '自定义边距',
    shortLabel: '自定义',
    defaultMarginMm: 6,
    summary: '自由调节四边安全留白（0～15mm）',
    driverTips: [
      '打印时请保持 100% / 实际大小，不要勾选“缩放至适合页面”',
      '首次打印建议开启页眉 5cm 校准尺，先用普通 A4 白纸比划',
    ],
  },
};

export const SIZE_PRESETS: Record<
  SizePresetKey,
  { label: string; shortLabel: string; desc: string; landscapeWidthMm: number; portraitHeightMm: number; squareSizeMm: number }
> = {
  compact: {
    label: '小巧·多写字',
    shortLabel: '小巧',
    desc: '横宽 4.0cm · 竖高 3.8cm（一页可排约 28～32 张）',
    landscapeWidthMm: 40,
    portraitHeightMm: 38,
    squareSizeMm: 34,
  },
  standard: {
    label: '标准·均衡',
    shortLabel: '标准',
    desc: '横宽 4.5cm · 竖高 4.2cm（清晰好剪，留白充足）',
    landscapeWidthMm: 45,
    portraitHeightMm: 42,
    squareSizeMm: 38,
  },
  large: {
    label: '偏大·清晰',
    shortLabel: '偏大',
    desc: '横宽 4.8cm · 竖高 4.6cm（照片大气，适合少字日）',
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
