import { JOURNAL_CELL_H_MM, JOURNAL_CELL_W_MM } from '../core/printerProfiles.ts';
import { computeStickerMetrics } from '../core/layoutEngine.ts';
import type { LayoutSettings, PhotoRecord } from '../core/types.ts';

interface JournalMockupProps {
  photo: PhotoRecord;
  settings: LayoutSettings;
  onUpdate: (
    id: string,
    patch: Partial<Pick<PhotoRecord, 'customScale' | 'manualRotate' | 'copies'>>
  ) => void;
  onDelete: (id: string) => void;
}

export function JournalMockup({ photo, settings, onUpdate, onDelete }: JournalMockupProps) {
  const m = computeStickerMetrics(photo, settings);
  const pxPerMm = 2.1;
  const padMm = 2;
  const leftMm = m.orientation === 'portrait' ? padMm : Math.max(0, (JOURNAL_CELL_W_MM - m.outerW) / 2);
  const topMm = padMm;

  const wCm = (m.outerW / 10).toFixed(1);
  const hCm = (m.outerH / 10).toFixed(1);
  const bottomLeftCm = Math.max(0, (JOURNAL_CELL_H_MM - topMm - m.outerH) / 10).toFixed(1);
  const rightLeftCm = Math.max(0, (JOURNAL_CELL_W_MM - leftMm - m.outerW) / 10).toFixed(1);
  const orientLabel =
    m.orientation === 'landscape' ? '横图' : m.orientation === 'portrait' ? '竖图' : '方图';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        {/* 5×7cm 留白模拟格子 */}
        <div
          className="journal-ruled-bg relative shrink-0 overflow-hidden rounded-lg border border-[#d7cfc2] shadow-inner"
          style={{ width: JOURNAL_CELL_W_MM * pxPerMm, height: JOURNAL_CELL_H_MM * pxPerMm }}
        >
          <div
            className="absolute flex items-center justify-center overflow-hidden border border-dashed border-[#b85d3b] bg-white shadow-sm"
            style={{
              left: leftMm * pxPerMm,
              top: topMm * pxPerMm,
              width: m.outerW * pxPerMm,
              height: m.outerH * pxPerMm,
            }}
          >
            <img
              src={photo.thumbUrl}
              alt=""
              style={{
                width: m.rawImgW * pxPerMm,
                height: m.rawImgH * pxPerMm,
                transform: photo.manualRotate ? 'rotate(90deg)' : 'none',
                maxWidth: 'none',
                maxHeight: 'none',
              }}
            />
          </div>
          <span className="pointer-events-none absolute right-1 bottom-1 rounded bg-[#fffef9]/90 px-1 text-[9px] text-[#968b7c]">
            5×7cm 格
          </span>
        </div>

        {/* 右侧信息与核心快捷操作 */}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="text-[12px] leading-relaxed text-[#766d62]">
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-[#fcf1ec] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#b85d3b]">
                {orientLabel}
              </span>
              <strong className="text-[13px] text-[#2c2721] tabular-nums">
                {wCm} × {hCm} cm
              </strong>
            </div>
            <div className="mt-1">
              {m.orientation === 'portrait'
                ? `贴左上角：右留 ${rightLeftCm}cm · 下留 ${bottomLeftCm}cm`
                : `贴上方：下方留 ${bottomLeftCm}cm 写字`}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <span>
                清晰度{' '}
                <strong className={m.lowResWarning ? 'text-[#c44536]' : 'text-[#3b7a57]'}>
                  {m.effectivePpi} PPI
                </strong>
              </span>
              {photo.exifDate && <span>· {photo.exifDate}</span>}
            </div>
            {m.lowResWarning && (
              <div className="mt-1 inline-block rounded bg-[#fff2e8] px-1.5 py-0.5 text-[11px] font-medium text-[#b54708]">
                原图偏小，印出可能偏糊
              </div>
            )}
            {(m.outerW > 50 || m.outerH > 70) && (
              <div className="mt-1 inline-block rounded bg-[#fdf2f0] px-1.5 py-0.5 text-[11px] font-medium text-[#c44536]">
                超出 5×7cm 格子，建议调小
              </div>
            )}
          </div>

          <div>
            <div className="mb-0.5 flex items-center justify-between text-[12px]">
              <span className="text-[#4f4840]">单张缩放</span>
              <span className="font-semibold text-[#b85d3b] tabular-nums">
                {Math.round(photo.customScale * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={60}
              max={140}
              step={5}
              value={Math.round(photo.customScale * 100)}
              onChange={(e) => onUpdate(photo.id, { customScale: Number(e.target.value) / 100 })}
              className="h-8 w-full cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#e5dfd5] bg-[#faf8f5] px-2.5 py-1.5 text-[12.5px]">
            <span className="text-[#4f4840]">打印份数</span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onUpdate(photo.id, { copies: Math.max(1, photo.copies - 1) })}
                disabled={photo.copies <= 1}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#d3c9ba] bg-white text-base font-bold disabled:opacity-40"
              >
                -
              </button>
              <strong className="w-5 text-center tabular-nums">{photo.copies}</strong>
              <button
                type="button"
                onClick={() => onUpdate(photo.id, { copies: photo.copies + 1 })}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#d3c9ba] bg-white text-base font-bold"
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => onUpdate(photo.id, { manualRotate: !photo.manualRotate })}
          className="min-h-[42px] rounded-xl border border-[#d3c9ba] bg-white text-[13px] font-semibold text-[#2c2721]"
        >
          旋转 90°
        </button>
        <button
          type="button"
          onClick={() => onUpdate(photo.id, { customScale: 1, manualRotate: false, copies: 1 })}
          className="min-h-[42px] rounded-xl border border-[#d3c9ba] bg-white text-[13px] font-semibold text-[#2c2721]"
        >
          还原
        </button>
        <button
          type="button"
          onClick={() => onDelete(photo.id)}
          className="min-h-[42px] rounded-xl border border-[#ebc9c4] bg-[#fdf4f2] text-[13px] font-semibold text-[#c44536]"
        >
          删除
        </button>
      </div>
    </div>
  );
}
