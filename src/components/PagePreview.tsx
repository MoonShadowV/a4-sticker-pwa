import { formatShortDate } from '../core/exifDate.ts';
import { A4_HEIGHT_MM, A4_WIDTH_MM } from '../core/printerProfiles.ts';
import type { LayoutSettings, PackedPage } from '../core/types.ts';

interface PagePreviewProps {
  page: PackedPage;
  settings: LayoutSettings;
  marginMm: number;
  selectedId: string | null;
  zoomed: boolean;
  onSelect: (id: string) => void;
}

export function PagePreview({
  page,
  settings,
  marginMm,
  selectedId,
  zoomed,
  onSelect,
}: PagePreviewProps) {
  const toPctX = (mm: number) => `${(mm / A4_WIDTH_MM) * 100}%`;
  const toPctY = (mm: number) => `${(mm / A4_HEIGHT_MM) * 100}%`;

  return (
    <div
      className={
        zoomed
          ? 'relative w-[170%] max-w-[920px] shrink-0 overflow-hidden rounded-[4px] bg-white shadow-[0_10px_32px_rgba(44,39,33,0.14)] ring-1 ring-[#e2dbd0]'
          : 'relative h-full max-h-full max-w-full shrink-0 overflow-hidden rounded-[4px] bg-white shadow-[0_8px_28px_rgba(44,39,33,0.12)] ring-1 ring-[#e2dbd0] transition-all duration-200'
      }
      style={{ aspectRatio: `${A4_WIDTH_MM} / ${A4_HEIGHT_MM}` }}
    >
      {/* 打印安全边距参考线（成品图不含此框） */}
      {marginMm > 0 && (
        <div
          className="pointer-events-none absolute border border-dotted border-[#b85d3b]/30"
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
          className="pointer-events-none absolute border-x border-b border-[#666]"
          style={{
            left: toPctX(3),
            top: toPctY(1),
            width: toPctX(50),
            height: toPctY(1.4),
          }}
        />
      )}

      {page.items.map((st) => {
        const isSelected = st.photo.id === selectedId;
        const dateLabel = settings.showDateStamp ? formatShortDate(st.photo.exifDate) : null;
        const imgWidthPct = (st.rawImgW / st.w) * 100;
        const imgHeightPct = (st.rawImgH / st.h) * 100;

        return (
          <button
            key={`${st.photo.id}-${st.copyIndex}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(st.photo.id);
            }}
            aria-label={`编辑照片 ${st.photo.name}`}
            className={`absolute overflow-hidden border-0 bg-white p-0 select-none ${
              settings.guideStyle === 'dashed'
                ? 'outline outline-1 outline-dashed outline-[#c2c2c2] -outline-offset-[0.5px]'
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
              alt=""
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
              <span className="pointer-events-none absolute right-[4%] bottom-[2%] rounded-[2px] bg-white/90 px-0.5 text-[6px] leading-none text-[#766d62]">
                {dateLabel}
              </span>
            )}

            {st.lowResWarning && (
              <span className="pointer-events-none absolute top-[4%] left-[4%] h-2.5 w-2.5 rounded-full bg-[#e07a16] ring-1 ring-white" />
            )}
          </button>
        );
      })}
    </div>
  );
}
