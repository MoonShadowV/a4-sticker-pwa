export type PrinterMode = 'l8168-3mm' | 'l8168-borderless' | 'generic-5mm' | 'custom';
export type TargetPpi = 300 | 360;
export type PackMode = 'maxrects' | 'shelf';
export type GuideStyle = 'dashed' | 'corners' | 'none';
export type SharpenLevel = 'none' | 'glossy' | 'matte';
export type ShadowLiftLevel = 'none' | 'mild' | 'medium';
export type ExportFormat = 'jpeg' | 'png';
export type Orientation = 'landscape' | 'portrait' | 'square';
export type SizePresetKey = 'standard' | 'compact' | 'large';

export interface PhotoRecord {
  id: string;
  name: string;
  file: Blob;
  thumbUrl: string;
  naturalW: number;
  naturalH: number;
  exifDate: string | null;
  customScale: number;
  manualRotate: boolean;
  copies: number;
  order: number;
}

export interface LayoutSettings {
  printerMode: PrinterMode;
  targetPpi: TargetPpi;
  exportFormat: ExportFormat;
  jpegQuality: number;
  packMode: PackMode;
  landscapeWidthMm: number;
  portraitHeightMm: number;
  squareSizeMm: number;
  stickerBorderMm: number;
  gapMm: number;
  customMarginMm: number;
  guideStyle: GuideStyle;
  autoRotate: boolean;
  compactSort: boolean;
  showDateStamp: boolean;
  showRuler: boolean;
  sharpen: SharpenLevel;
  shadowLift: ShadowLiftLevel;
}

export interface StickerMetrics {
  orientation: Orientation;
  effRatio: number;
  imgW: number;
  imgH: number;
  rawImgW: number;
  rawImgH: number;
  outerW: number;
  outerH: number;
  effectivePpi: number;
  lowResWarning: boolean;
}

export interface PlacedSticker {
  photo: PhotoRecord;
  copyIndex: number;
  orientation: Orientation;
  imgW: number;
  imgH: number;
  rawImgW: number;
  rawImgH: number;
  outerW: number;
  outerH: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
  totalRotDeg: 0 | 90 | 180 | 270;
  effectivePpi: number;
  lowResWarning: boolean;
}

export interface PackedPage {
  pageNum: number;
  items: PlacedSticker[];
  utilPercent: number;
}

export interface PackedResult {
  pages: PackedPage[];
  totalStickers: number;
  avgUtilPercent: number;
  marginMm: number;
  usableW: number;
  usableH: number;
  lowResCount: number;
}

export interface ExportPageResult {
  pageNum: number;
  stickerCount: number;
  widthPx: number;
  heightPx: number;
  dpi: TargetPpi;
  format: ExportFormat;
  blob: Blob;
  url: string;
  filename: string;
}

export interface FitAdjustment {
  landscapeWidthMm: number;
  portraitHeightMm: number;
  squareSizeMm: number;
  targetPages: number;
  overflowCount: number;
}

export interface ExportProgress {
  phase: 'preparing' | 'sticker' | 'encoding' | 'done';
  pageNum: number;
  totalPages: number;
  stickerIndex: number;
  totalStickersInPage: number;
  percent: number;
  message: string;
}
