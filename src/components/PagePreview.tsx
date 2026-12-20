import { formatShortDate } from '../core/exifDate.ts';
import { A4_HEIGHT_MM, A4_WIDTH_MM } from '../core/printerProfiles.ts';
import type { LayoutSettings, PackedPage } from '../core/types.ts';

interface PagePreviewProps {
  page: PackedPage;
  totalPages: number;
  settings: LayoutSettings;
  marginMm: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

export function PagePreview({
  page,
  totalPages,
  settings,
  marginMm,
  selectedId,
  onSelect,
  onDelete,
}: PagePreviewProps) {
  const aspectRatio = `${A4_WIDTH_MM} / ${A4_HEIGHT_MM}`;
  const toPctX = (mm: number) => `${(mm / A4_WIDTH_MM) * 100}%`;
  const toPctY = (mm: number) => `${(mm / A4_HEIGHT_MM) * 100}%`;

  return (
    <div className="flex w-full max-w-[680px] flex-col items-center gap-2">
      <div className="flex w-full items-center justify-between px-1 text-[12px] font-medium text-[#756c61]">
        <span>
          第 {page.pageNum} / {totalPages} 页 · {page.items.length} 张照片
        </span>
        <span className="tabular-nums">版面利用率 {page.utilPercent}%</span>
      </div>

      <div
        className="relative w-full overflow-hidden rounded-[4px] bg-white shadow-[0_8px_28px_rgba(47,42,36,0.12)] ring-1 ring-[#e5dfd5]"
        style={{ aspectRatio }}
      >
        {/* 打印安全边距虚线参考（导出成品图不会包含此参考框） */}
        {marginMm > 0 && (
          <div
            className="pointer-events-none absolute border border-dotted border-[#b85d3b]/35"
            style={{
              left: toPctX(marginMm),
              top: toPctY(marginMm),
              width: toPctX(A4_WIDTH_MM - 2 * marginMm),
              height: toPctY(A4_HEIGHT_MM - 2 * marginMm),
            }}
          />
        )}

        {settings.showRuler && (
          <div
            className="pointer-events-none absolute border-x border-b border-[#666] text-center text-[8px] leading-none text-[#555]"
            style={{
              left: toPctX(3),
              top: toPctY(1),
              width: toPctX(50),
              height: toPctY(1.6),
            }}
          />
        )}

        {page.items.map((st) => {
          const isSelected = st.photo.id === selectedId;
          const dateLabel = settings.showDateStamp ? formatShortDate(st.photo.exifDate) : null;
          // 注意：外框 st.w x st.h 占页面比例，内部 <img> 按未旋转比例定位在中心并旋转 totalRotDeg
          const imgWidthPct = (st.rawImgW / st.w) * 100;
          const imgHeightPct = (st.rawImgH / st.h) * 100;

          return (
            <div
              key={`${st.photo.id}-${st.copyIndex}`}
              onClick={() => onSelect(st.photo.id)}
              className={`group absolute cursor-pointer overflow-hidden bg-white select-none ${
                settings.guideStyle === 'dashed'
                  ? 'outline outline-1 outline-dashed outline-[#b8b8b8] -outline-offset-[0.5px]'
                  : ''
              } ${isSelected ? 'z-10 !outline-2 !outline-solid !outline-[#b85d3b]' : ''}`}
              style={{
                left: toPctX(st.x),
                top: toPctY(st.y),
                width: toPctX(st.w),
                height: toPctY(st.h),
              }}
            >
              <img
                src={st.photo.thumbUrl}
                alt={st.photo.name}
                draggable={false}
                className="pointer-events-none absolute top-1/2 left-1/2 block max-w-none max-h-none"
                style={{
                  width: `${imgWidthPct}%`,
                  height: `${imgHeightPct}%`,
                  transform: `translate(-50%, -50%) rotate(${st.totalRotDeg}deg)`,
                }}
              />

              {settings.guideStyle === 'corners' && (
                <>
                  <span className="pointer-events-none absolute top-0 left-0 h-[10%] w-[10%] border-t border-l border-[#999]" />
                  <span className="pointer-events-none absolute top-0 right-0 h-[10%] w-[10%] border-t border-r border-[#999]" />
                  <span className="pointer-events-none absolute bottom-0 left-0 h-[10%] w-[10%] border-b border-l border-[#999]" />
                  <span className="pointer-events-none absolute bottom-0 right-0 h-[10%] w-[10%] border-b border-r border-[#999]" />
                </>
              )}

              {dateLabel && (
                <span className="pointer-events-none absolute right-[4%] bottom-[2%] rounded-[2px] bg-white/90 px-0.5 text-[7px] leading-none text-[#756c61]">
                  {dateLabel}
                </span>
              )}

              {st.lowResWarning && (
                <span className="pointer-events-none absolute top-[3%] left-[3%] rounded bg-[#b54708]/90 px-1 py-0.5 text-[9px] leading-none font-bold text-white">
                  偏糊
                </span>
              )}

              <button
                type="button"
                aria-label="删除"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(st.photo.id);
                }}
                className={`absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#c44536]/90 text-[12px] leading-none text-white transition-opacity ${
                  isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
