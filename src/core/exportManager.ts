import { injectPngMetadata } from './binaryMetadata.ts';
import { formatShortDate } from './exifDate.ts';
import { getA4Pixels } from './printerProfiles.ts';
import type {
  ExportPageResult,
  ExportProgress,
  LayoutSettings,
  PackedResult,
} from './types.ts';
import type { WorkerRequest, WorkerResponse } from './imagePipeline.worker.ts';

function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.clearRect(0, 0, 1, 1);
}

/**
 * 在主线程使用 iOS Safari 原生 Apple ImageIO 逐张解码 HEIC/JPG/PNG，
 * 并通过 `{ colorSpace: 'srgb' }` 自动把 Display P3 准确转换到 sRGB。
 * 仅当原图大于目标 2.5 倍时预降采样到 2 倍中间尺寸，避免 48MP 撑爆内存。
 */
async function decodePhotoForTarget(
  blob: Blob,
  targetW: number,
  targetH: number
): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const bitmap = await createImageBitmap(blob, {
    imageOrientation: 'from-image',
  });
  const srcW = bitmap.width;
  const srcH = bitmap.height;

  const factor = Math.max(srcW / Math.max(1, targetW), srcH / Math.max(1, targetH));
  let drawW = srcW;
  let drawH = srcH;
  if (factor > 2.5) {
    drawW = Math.max(targetW, Math.round(targetW * 2));
    drawH = Math.max(targetH, Math.round(targetH * 2));
  }

  const canvas = document.createElement('canvas');
  canvas.width = drawW;
  canvas.height = drawH;
  const ctx = canvas.getContext('2d', {
    colorSpace: 'srgb',
    willReadFrequently: true,
  });
  if (!ctx) {
    bitmap.close();
    releaseCanvas(canvas);
    throw new Error('无法创建 sRGB 画布上下文');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, drawW, drawH);
  // 立即释放原图解码位图，严控 iOS 峰值内存
  bitmap.close();

  const imgData = ctx.getImageData(0, 0, drawW, drawH);
  releaseCanvas(canvas);

  return { data: imgData.data, width: drawW, height: drawH };
}

async function encodeRgbaToPngWithMeta(
  rgbaBuf: ArrayBuffer,
  width: number,
  height: number,
  dpi: number
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });
  if (!ctx) {
    releaseCanvas(canvas);
    throw new Error('无法创建 PNG 编码画布');
  }
  const imgData = new ImageData(new Uint8ClampedArray(rgbaBuf), width, height);
  ctx.putImageData(imgData, 0, 0);

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 编码失败'))), 'image/png');
  });
  releaseCanvas(canvas);

  const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
  const withMeta = injectPngMetadata(rawBytes, dpi);
  return new Blob([withMeta.buffer.slice(withMeta.byteOffset, withMeta.byteOffset + withMeta.byteLength) as ArrayBuffer], {
    type: 'image/png',
  });
}

type WorkerPayload = WorkerRequest extends infer U ? (U extends WorkerRequest ? Omit<U, 'reqId'> : never) : never;

class PipelineWorkerClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void }
  >();

  constructor() {
    this.worker = new Worker(new URL('./imagePipeline.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const resp = event.data;
      const entry = this.pending.get(resp.reqId);
      if (!entry) return;
      this.pending.delete(resp.reqId);
      if (resp.type === 'error') {
        entry.reject(new Error(resp.error));
      } else {
        entry.resolve(resp);
      }
    };
    this.worker.onerror = (e) => {
      const err = new Error(e.message || '图像处理 Worker 异常退出');
      for (const [, entry] of this.pending) {
        entry.reject(err);
      }
      this.pending.clear();
    };
  }

  send(msg: WorkerPayload, transfer: Transferable[] = []): Promise<WorkerResponse> {
    const reqId = this.nextId++;
    const full = { ...msg, reqId } as WorkerRequest;
    return new Promise((resolve, reject) => {
      this.pending.set(reqId, { resolve, reject });
      this.worker.postMessage(full, transfer);
    });
  }

  dispose(): void {
    this.worker.terminate();
    this.pending.clear();
  }
}

export async function generateExportPages(
  packed: PackedResult,
  settings: LayoutSettings,
  onProgress?: (p: ExportProgress) => void
): Promise<ExportPageResult[]> {
  if (packed.pages.length === 0) return [];

  const { width: pageW, height: pageH, pxPerMm } = getA4Pixels(settings.targetPpi);
  const client = new PipelineWorkerClient();
  const results: ExportPageResult[] = [];
  const totalPages = packed.pages.length;
  const totalStickersAll = packed.pages.reduce((s, p) => s + p.items.length, 0);
  let completedStickers = 0;

  try {
    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      const page = packed.pages[pIdx];
      const basePct = Math.round((completedStickers / Math.max(1, totalStickersAll)) * 90);
      onProgress?.({
        phase: 'preparing',
        pageNum: page.pageNum,
        totalPages,
        stickerIndex: 0,
        totalStickersInPage: page.items.length,
        percent: basePct,
        message: `正在准备第 ${page.pageNum} / ${totalPages} 页画布…`,
      });

      await client.send({
        type: 'init-page',
        pageW,
        pageH,
        showRuler: settings.showRuler,
        pxPerMm,
      });

      for (let i = 0; i < page.items.length; i++) {
        const st = page.items[i];
        const pct = Math.round(((completedStickers + i) / Math.max(1, totalStickersAll)) * 90);
        onProgress?.({
          phase: 'sticker',
          pageNum: page.pageNum,
          totalPages,
          stickerIndex: i + 1,
          totalStickersInPage: page.items.length,
          percent: Math.max(4, pct),
          message: `正在排版第 ${page.pageNum} 页（${i + 1} / ${page.items.length} 张）…`,
        });

        const targetImgW = Math.max(1, Math.round(st.rawImgW * pxPerMm));
        const targetImgH = Math.max(1, Math.round(st.rawImgH * pxPerMm));
        const decoded = await decodePhotoForTarget(st.photo.file, targetImgW, targetImgH);

        const dateStamp = settings.showDateStamp ? formatShortDate(st.photo.exifDate) : null;
        const srcCopy = decoded.data;
        const transferBuf = srcCopy.buffer.slice(
          srcCopy.byteOffset,
          srcCopy.byteOffset + srcCopy.byteLength
        ) as ArrayBuffer;

        await client.send(
          {
            type: 'process-sticker',
            srcData: new Uint8ClampedArray(transferBuf),
            srcW: decoded.width,
            srcH: decoded.height,
            targetImgW,
            targetImgH,
            totalRotDeg: st.totalRotDeg,
            boxX: Math.round(st.x * pxPerMm),
            boxY: Math.round(st.y * pxPerMm),
            boxW: Math.round(st.w * pxPerMm),
            boxH: Math.round(st.h * pxPerMm),
            guideStyle: settings.guideStyle,
            pxPerMm,
            sharpen: settings.sharpen,
            shadowLift: settings.shadowLift,
            dateStamp,
          },
          [transferBuf]
        );
      }

      completedStickers += page.items.length;
      const encPct = Math.min(98, Math.round(90 + ((pIdx + 0.5) / totalPages) * 10));
      onProgress?.({
        phase: 'encoding',
        pageNum: page.pageNum,
        totalPages,
        stickerIndex: page.items.length,
        totalStickersInPage: page.items.length,
        percent: encPct,
        message: `正在生成第 ${page.pageNum} 页高清图片…`,
      });

      const finished = await client.send({
        type: 'finish-page',
        format: settings.exportFormat,
        dpi: settings.targetPpi,
        jpegQuality: settings.jpegQuality,
      });

      let blob: Blob;
      let ext: string;
      if (finished.type === 'finished-jpeg') {
        blob = new Blob([finished.buffer], { type: 'image/jpeg' });
        ext = 'jpg';
      } else if (finished.type === 'finished-rgba') {
        blob = await encodeRgbaToPngWithMeta(
          finished.buffer,
          finished.width,
          finished.height,
          settings.targetPpi
        );
        ext = 'png';
      } else {
        throw new Error('意外的 Worker 返回类型');
      }

      const filename = `手帐贴纸_A4_${settings.targetPpi}DPI_第${page.pageNum}页.${ext}`;
      results.push({
        pageNum: page.pageNum,
        stickerCount: page.items.length,
        widthPx: pageW,
        heightPx: pageH,
        dpi: settings.targetPpi,
        format: settings.exportFormat,
        blob,
        url: URL.createObjectURL(blob),
        filename,
      });
    }

    onProgress?.({
      phase: 'done',
      pageNum: totalPages,
      totalPages,
      stickerIndex: 0,
      totalStickersInPage: 0,
      percent: 100,
      message: '全部成品图生成完成',
    });

    return results;
  } finally {
    client.dispose();
  }
}

/**
 * 为预览列表生成轻量 320px 缩略图，避免几十张 48MP 原图常驻 DOM 造成 iPhone 内存溢出。
 */
export async function createThumbnailFromFile(
  blob: Blob
): Promise<{ thumbUrl: string; naturalW: number; naturalH: number }> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const naturalW = bitmap.width;
  const naturalH = bitmap.height;

  const maxSide = 320;
  const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
  const tw = Math.max(1, Math.round(naturalW * scale));
  const th = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });
  if (!ctx) {
    bitmap.close();
    releaseCanvas(canvas);
    throw new Error('无法生成缩略图');
  }
  ctx.drawImage(bitmap, 0, 0, tw, th);
  bitmap.close();

  const thumbBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('缩略图编码失败'))),
      'image/jpeg',
      0.82
    );
  });
  releaseCanvas(canvas);

  return {
    thumbUrl: URL.createObjectURL(thumbBlob),
    naturalW,
    naturalH,
  };
}
