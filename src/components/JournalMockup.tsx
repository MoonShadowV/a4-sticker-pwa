import { JOURNAL_CELL_H_MM, JOURNAL_CELL_W_MM } from '../core/printerProfiles.ts';
import { computeStickerMetrics } from '../core/layoutEngine.ts';
import type { LayoutSettings, PhotoRecord } from '../core/types.ts';

interface JournalMockupProps {
  photo: PhotoRecord;
  settings: LayoutSettings;
  onUpdate: (id: string, patch: Partial<Pick<PhotoRecord, 'customScale' | 'manualRotate' | 'copies'>>) => void;
  onDelete: (id: string) => void;
}

export function JournalMockup({ photo, settings, onUpdate, onDelete }: JournalMockupProps) {
  const m = computeStickerMetrics(photo, settings);
  const pxPerMm = 2.4;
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
    <section className="rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-[13px] font-bold text-[#2f2a24]">单张微调 · 5×7cm 留白模拟</h3>
        <span className="rounded-full bg-[#fdf2ed] px-2 py-0.5 text-[11px] font-semibold text-[#b85d3b]">
          {orientLabel}
        </span>
      </div>

      <div className="mb-3 flex items-start gap-3">
        <div
          className="journal-ruled-bg relative shrink-0 overflow-hidden rounded-md border border-[#d7cfc2] shadow-inner"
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
              alt={photo.name}
              style={{
                width: m.rawImgW * pxPerMm,
                height: m.rawImgH * pxPerMm,
                transform: photo.manualRotate ? 'rotate(90deg)' : 'none',
                maxWidth: 'none',
                maxHeight: 'none',
              }}
            />
          </div>
          <span className="pointer-events-none absolute right-1 bottom-1 rounded bg-[#fffef9]/90 px-1 text-[9px] text-[#9b9081]">
            5×7cm
          </span>
        </div>

        <div className="min-w-0 flex-1 text-[12px] leading-relaxed text-[#756c61]">
          <div className="truncate font-semibold text-[#2f2a24]">{photo.name}</div>
          <div>
            成品尺寸：<strong className="text-[#2f2a24]">{wCm} × {hCm} cm</strong>
          </div>
          <div>
            有效清晰度：
            <strong className={m.lowResWarning ? 'text-[#c44536]' : 'text-[#3b7a57]'}>
              {m.effectivePpi} PPI
            </strong>
          </div>
          {m.orientation === 'portrait' ? (
            <>
              <div>贴左上角：右侧留白 <strong className="text-[#2f2a24]">{rightLeftCm} cm</strong></div>
              <div>下方留白 <strong className="text-[#2f2a24]">{bottomLeftCm} cm</strong></div>
            </>
          ) : (
            <div>贴上方：下方留白 <strong className="text-[#2f2a24]">{bottomLeftCm} cm</strong> 写字</div>
          )}
          {photo.exifDate && (
            <div>拍摄日期：{photo.exifDate}</div>
          )}
          {m.lowResWarning && (
            <div className="mt-1 rounded bg-[#fff2e8] px-1.5 py-0.5 text-[11px] font-medium text-[#b54708]">
              原图分辨率偏低，印出可能偏糊
            </div>
          )}
          {(m.outerW > 50 || m.outerH > 70) && (
            <div className="mt-1 rounded bg-[#fdf2f0] px-1.5 py-0.5 text-[11px] font-medium text-[#c44536]">
              已超出 5×7cm 格子，建议缩小
            </div>
          )}
        </div>
      </div>

      <div className="mb-2.5">
        <div className="mb-1 flex items-center justify-between text-[12.5px]">
          <span>单张缩放</span>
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
          className="h-7 w-full cursor-pointer"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2 flex items-center justify-between rounded-lg border border-[#e5dfd5] bg-white px-3 py-1.5 text-[12.5px]">
          <span>打印份数</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onUpdate(photo.id, { copies: Math.max(1, photo.copies - 1) })}
              disabled={photo.copies <= 1}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[#d3c9ba] bg-[#faf8f5] text-base font-bold disabled:opacity-40"
            >
              -
            </button>
            <strong className="w-5 text-center tabular-nums">{photo.copies}</strong>
            <button
              type="button"
              onClick={() => onUpdate(photo.id, { copies: photo.copies + 1 })}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[#d3c9ba] bg-[#faf8f5] text-base font-bold"
            >
              +
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onUpdate(photo.id, { manualRotate: !photo.manualRotate })}
          className="min-h-[38px] rounded-lg border border-[#d3c9ba] bg-white text-[12.5px] font-semibold text-[#2f2a24]"
        >
          旋转 90°
        </button>
        <button
          type="button"
          onClick={() => onUpdate(photo.id, { customScale: 1, manualRotate: false, copies: 1 })}
          className="min-h-[38px] rounded-lg border border-[#d3c9ba] bg-white text-[12.5px] font-semibold text-[#2f2a24]"
        >
          恢复默认
        </button>
        <button
          type="button"
          onClick={() => onDelete(photo.id)}
          className="col-span-2 min-h-[38px] rounded-lg border border-[#ebc9c4] bg-white text-[12.5px] font-semibold text-[#c44536]"
        >
          删除这张照片
        </button>
      </div>
    </section>
  );
}
