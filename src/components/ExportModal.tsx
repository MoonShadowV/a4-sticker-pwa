import { useState } from 'react';
import { PRINTER_PROFILES } from '../core/printerProfiles.ts';
import type { ExportPageResult, PrinterMode } from '../core/types.ts';

interface ExportModalProps {
  pages: ExportPageResult[];
  printerMode: PrinterMode;
  onClose: () => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ExportModal({ pages, printerMode, onClose }: ExportModalProps) {
  const [showTips, setShowTips] = useState(true);
  const profile = PRINTER_PROFILES[printerMode];

  const handleShare = async (page: ExportPageResult) => {
    const file = new File([page.blob], page.filename, { type: page.blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: page.filename });
      } catch {
        // 用户取消分享
      }
    }
  };

  const supportsFileShare = (() => {
    if (!pages.length || !navigator.canShare) return false;
    try {
      const f = new File([pages[0].blob], pages[0].filename, { type: pages[0].blob.type });
      return navigator.canShare({ files: [f] });
    } catch {
      return false;
    }
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="sheet-enter flex max-h-[92dvh] w-full max-w-[680px] flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#e5dfd5] px-4 py-3.5">
          <div>
            <h2 className="text-[15px] font-bold text-[#2c2721]">
              已生成 {pages.length} 张高清 A4 贴纸图
            </h2>
            <p className="text-[11.5px] text-[#766d62]">
              无页眉页脚 · 已内嵌真实打印尺寸信息
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-lg border border-[#d3c9ba] px-3 text-[13px] font-semibold"
          >
            完成
          </button>
        </div>

        <div className="overscroll-contain flex-1 space-y-4 overflow-y-auto p-4 pb-6">
          <div className="rounded-xl border border-[#f0e2d0] bg-[#fff9f2] p-3 text-[12px] text-[#7d522d]">
            <button
              type="button"
              onClick={() => setShowTips((v) => !v)}
              className="flex w-full items-center justify-between font-bold"
            >
              <span>打印核对清单（{profile.shortLabel}）</span>
              <span>{showTips ? '收起' : '展开'}</span>
            </button>
            {showTips && (
              <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed">
                {profile.driverTips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
                <li>
                  iPhone 保存：点下方 <strong>「隔空投送 / 存到相册」</strong>，或直接{' '}
                  <strong>长按图片 → 存储到“照片”</strong>
                </li>
              </ul>
            )}
          </div>

          {pages.map((page) => (
            <div
              key={page.pageNum}
              className="flex flex-col items-center gap-3 rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3"
            >
              <div className="flex w-full flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[13.5px] font-bold text-[#2c2721]">
                    第 {page.pageNum} 页（{page.stickerCount} 张照片）
                  </div>
                  <div className="text-[11.5px] text-[#766d62] tabular-nums">
                    210 × 297 mm · {page.dpi} DPI ·{' '}
                    <strong className="text-[#3b7a57]">{formatSize(page.blob.size)}</strong>
                  </div>
                </div>

                <div className="flex gap-2">
                  {supportsFileShare && (
                    <button
                      type="button"
                      onClick={() => handleShare(page)}
                      className="min-h-[42px] rounded-xl bg-[#b85d3b] px-3.5 text-[13px] font-semibold text-white"
                    >
                      隔空投送 / 存相册
                    </button>
                  )}
                  <a
                    href={page.url}
                    download={page.filename}
                    className="inline-flex min-h-[42px] items-center rounded-xl border border-[#d3c9ba] bg-white px-3.5 text-[13px] font-semibold text-[#2c2721]"
                  >
                    下载图片
                  </a>
                </div>
              </div>

              <img
                src={page.url}
                alt={page.filename}
                className="max-h-[420px] w-auto rounded border border-[#e5dfd5] bg-white shadow-sm"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
