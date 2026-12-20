import resize, { initResize } from '@jsquash/resize';
import encodeJpeg, { init as initJpegEnc } from '@jsquash/jpeg/encode';
import resizeWasmUrl from '@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm?url';
import mozjpegEncWasmUrl from '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm?url';
import { injectJpegMetadata } from './binaryMetadata.ts';
import {
  applyShadowLift,
  applyUnsharpMask,
  blitStickerToPage,
  drawCalibrationRuler,
  rotateRgba,
} from './imageFilters.ts';
import type {
  ExportFormat,
  GuideStyle,
  ShadowLiftLevel,
  SharpenLevel,
  TargetPpi,
} from './types.ts';

let wasmReadyPromise: Promise<void> | null = null;

function ensureWasmReady(): Promise<void> {
  if (!wasmReadyPromise) {
    wasmReadyPromise = (async () => {
      const [resizeBuf, jpegBuf] = await Promise.all([
        fetch(resizeWasmUrl).then((r) => {
          if (!r.ok) throw new Error(`无法加载缩放 WASM：${r.status}`);
          return r.arrayBuffer();
        }),
        fetch(mozjpegEncWasmUrl).then((r) => {
          if (!r.ok) throw new Error(`无法加载 MozJPEG WASM：${r.status}`);
          return r.arrayBuffer();
        }),
      ]);
      const [resizeModule, jpegModule] = await Promise.all([
        WebAssembly.compile(resizeBuf),
        WebAssembly.compile(jpegBuf),
      ]);
      await Promise.all([initResize(resizeModule), initJpegEnc(jpegModule)]);
    })().catch((err) => {
      wasmReadyPromise = null;
      throw err;
    });
  }
  return wasmReadyPromise;
}

let pageBuffer: Uint8ClampedArray<ArrayBuffer> | null = null;
let pageW = 0;
let pageH = 0;

export type WorkerRequest =
  | {
      type: 'init-page';
      reqId: number;
      pageW: number;
      pageH: number;
      showRuler: boolean;
      pxPerMm: number;
    }
  | {
      type: 'process-sticker';
      reqId: number;
      srcData: Uint8ClampedArray<ArrayBuffer>;
      srcW: number;
      srcH: number;
      targetImgW: number;
      targetImgH: number;
      totalRotDeg: 0 | 90 | 180 | 270;
      boxX: number;
      boxY: number;
      boxW: number;
      boxH: number;
      guideStyle: GuideStyle;
      pxPerMm: number;
      sharpen: SharpenLevel;
      shadowLift: ShadowLiftLevel;
      dateStamp: string | null;
    }
  | {
      type: 'finish-page';
      reqId: number;
      format: ExportFormat;
      dpi: TargetPpi;
      jpegQuality: number;
    }
  | {
      type: 'release';
      reqId: number;
    };

export type WorkerResponse =
  | { type: 'ok'; reqId: number }
  | {
      type: 'finished-jpeg';
      reqId: number;
      buffer: ArrayBuffer;
      width: number;
      height: number;
    }
  | {
      type: 'finished-rgba';
      reqId: number;
      buffer: ArrayBuffer;
      width: number;
      height: number;
    }
  | { type: 'error'; reqId: number; error: string };

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'init-page') {
      await ensureWasmReady();
      pageW = msg.pageW;
      pageH = msg.pageH;
      pageBuffer = new Uint8ClampedArray(pageW * pageH * 4);
      // 填充纯白底 (255,255,255,255)
      pageBuffer.fill(255);
      if (msg.showRuler) {
        drawCalibrationRuler(pageBuffer, pageW, pageH, msg.pxPerMm);
      }
      const resp: WorkerResponse = { type: 'ok', reqId: msg.reqId };
      self.postMessage(resp);
      return;
    }

    if (msg.type === 'process-sticker') {
      if (!pageBuffer) {
        throw new Error('页面缓冲尚未初始化');
      }
      await ensureWasmReady();

      const tw = Math.max(1, Math.round(msg.targetImgW));
      const th = Math.max(1, Math.round(msg.targetImgH));

      // 1. WASM 线性空间 Lanczos-3 高质量重采样
      const srcImageData = new ImageData(msg.srcData, msg.srcW, msg.srcH);
      const resized = await resize(srcImageData, {
        width: tw,
        height: th,
        method: 'lanczos3',
        fitMethod: 'stretch',
        linearRGB: true,
        premultiply: true,
      });

      const pixels = resized.data;

      // 2. 哑光贴纸暗部轻微提亮补偿
      applyShadowLift(pixels, msg.shadowLift);

      // 3. 打印输出锐化（在重采样后施加）
      applyUnsharpMask(pixels, tw, th, msg.sharpen);

      // 4. 无损像素级 90/180/270 旋转
      const rotated = rotateRgba(pixels, tw, th, msg.totalRotDeg);

      // 5. 写入 A4 页面主缓冲（含贴纸白边、裁剪线、可选日期角标）
      blitStickerToPage({
        page: pageBuffer,
        pageW,
        pageH,
        photoRgba: rotated.data,
        photoW: rotated.width,
        photoH: rotated.height,
        boxX: msg.boxX,
        boxY: msg.boxY,
        boxW: msg.boxW,
        boxH: msg.boxH,
        guideStyle: msg.guideStyle,
        pxPerMm: msg.pxPerMm,
        dateStamp: msg.dateStamp,
      });

      const resp: WorkerResponse = { type: 'ok', reqId: msg.reqId };
      self.postMessage(resp);
      return;
    }

    if (msg.type === 'finish-page') {
      if (!pageBuffer) {
        throw new Error('页面缓冲尚未初始化');
      }
      await ensureWasmReady();

      const w = pageW;
      const h = pageH;

      if (msg.format === 'jpeg') {
        const imgData = new ImageData(pageBuffer, w, h);
        const encodedBuf = await encodeJpeg(imgData, {
          quality: msg.jpegQuality,
          baseline: true,
          arithmetic: false,
          progressive: false,
          optimize_coding: true,
          smoothing: 0,
          color_space: 3, // YCbCr
          quant_table: 3,
          trellis_multipass: true,
          trellis_opt_zero: false,
          trellis_opt_table: false,
          trellis_loops: 1,
          auto_subsample: false,
          chroma_subsample: 1, // 4:4:4 无色度抽样（色彩边缘最锐利）
          separate_chroma_quality: false,
          chroma_quality: msg.jpegQuality,
        });
        const rawBytes = new Uint8Array(encodedBuf);
        const withMeta = injectJpegMetadata(rawBytes, msg.dpi, true);
        // 释放页面大缓冲
        pageBuffer = null;
        pageW = 0;
        pageH = 0;

        const outBuf = withMeta.buffer.slice(
          withMeta.byteOffset,
          withMeta.byteOffset + withMeta.byteLength
        ) as ArrayBuffer;
        const resp: WorkerResponse = {
          type: 'finished-jpeg',
          reqId: msg.reqId,
          buffer: outBuf,
          width: w,
          height: h,
        };
        (self as unknown as Worker).postMessage(resp, [outBuf]);
        return;
      }

      // PNG 模式：把 RGBA 像素缓冲传回主线程做单次 PNG 编码并注入 pHYs/sRGB
      const rgbaBuf = pageBuffer.buffer.slice(
        pageBuffer.byteOffset,
        pageBuffer.byteOffset + pageBuffer.byteLength
      ) as ArrayBuffer;
      pageBuffer = null;
      pageW = 0;
      pageH = 0;

      const resp: WorkerResponse = {
        type: 'finished-rgba',
        reqId: msg.reqId,
        buffer: rgbaBuf,
        width: w,
        height: h,
      };
      (self as unknown as Worker).postMessage(resp, [rgbaBuf]);
      return;
    }

    if (msg.type === 'release') {
      pageBuffer = null;
      pageW = 0;
      pageH = 0;
      const resp: WorkerResponse = { type: 'ok', reqId: msg.reqId };
      self.postMessage(resp);
    }
  } catch (err) {
    const resp: WorkerResponse = {
      type: 'error',
      reqId: msg.reqId,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(resp);
  }
};
