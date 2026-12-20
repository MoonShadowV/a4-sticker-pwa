import { PRINTER_PROFILES, SIZE_PRESETS } from '../core/printerProfiles.ts';
import type {
  ExportFormat,
  GuideStyle,
  LayoutSettings,
  PackMode,
  PrinterMode,
  ShadowLiftLevel,
  SharpenLevel,
  SizePresetKey,
  TargetPpi,
} from '../core/types.ts';

interface SettingsPanelProps {
  settings: LayoutSettings;
  activePreset: SizePresetKey | null;
  onChange: (patch: Partial<LayoutSettings>, clearPreset?: boolean) => void;
  onSelectPreset: (key: SizePresetKey) => void;
}

export function SettingsPanel({
  settings,
  activePreset,
  onChange,
  onSelectPreset,
}: SettingsPanelProps) {
  const profile = PRINTER_PROFILES[settings.printerMode];

  return (
    <div className="flex flex-col gap-3.5">
      {/* 爱普生 L8168 打印适配 */}
      <section className="rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-[13px] font-bold text-[#2f2a24]">爱普生 L8168 打印模式</h3>
          <span className="rounded-full bg-[#fdf2ed] px-2 py-0.5 text-[11px] font-semibold text-[#b85d3b]">
            6 色照片机
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2">
          {(['l8168-3mm', 'l8168-borderless', 'custom'] as PrinterMode[]).map((mode) => {
            const p = PRINTER_PROFILES[mode];
            const active = settings.printerMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onChange({ printerMode: mode })}
                className={`rounded-lg border px-3 py-2 text-left transition ${
                  active
                    ? 'border-[#b85d3b] bg-[#fdf2ed] ring-1 ring-[#b85d3b]'
                    : 'border-[#e5dfd5] bg-white'
                }`}
              >
                <div className="text-[13px] font-semibold text-[#2f2a24]">{p.label}</div>
                <div className="mt-0.5 text-[11px] text-[#756c61]">{p.summary}</div>
              </button>
            );
          })}
        </div>

        {settings.printerMode === 'custom' && (
          <div className="mt-3">
            <div className="mb-1 flex justify-between text-[12.5px]">
              <span>自定义页边距</span>
              <span className="font-semibold text-[#b85d3b] tabular-nums">
                {settings.customMarginMm} mm
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={15}
              step={0.5}
              value={settings.customMarginMm}
              onChange={(e) => onChange({ customMarginMm: Number(e.target.value) })}
              className="h-7 w-full"
            />
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <div>
            <div className="mb-1 text-[11.5px] text-[#756c61]">输出分辨率（真实 PPI）</div>
            <div className="grid grid-cols-2 gap-1.5">
              {([360, 300] as TargetPpi[]).map((ppi) => (
                <button
                  key={ppi}
                  type="button"
                  onClick={() => onChange({ targetPpi: ppi })}
                  className={`min-h-[36px] rounded-lg border text-[12px] font-semibold ${
                    settings.targetPpi === ppi
                      ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                      : 'border-[#e5dfd5] bg-white text-[#2f2a24]'
                  }`}
                >
                  {ppi} PPI
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 text-[11.5px] text-[#756c61]">成品文件格式</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['jpeg', 'png'] as ExportFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => onChange({ exportFormat: fmt })}
                  className={`min-h-[36px] rounded-lg border text-[12px] font-semibold ${
                    settings.exportFormat === fmt
                      ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                      : 'border-[#e5dfd5] bg-white text-[#2f2a24]'
                  }`}
                >
                  {fmt === 'jpeg' ? 'JPG' : 'PNG'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="mt-2 text-[11px] leading-relaxed text-[#756c61]">
          {settings.targetPpi === 360
            ? '360 PPI（2976×4209 px）是 L8168 微压电喷头最佳原生输入分辨率。'
            : '300 PPI（2480×3508 px）更省内存、处理更快，画质依然细腻。'}
          {settings.exportFormat === 'jpeg'
            ? ' MozJPEG 4:4:4 编码并写入真实 DPI 与 sRGB ICC，单页约 3～6 MB。'
            : ' 无损 PNG 并写入 pHYs DPI 与 sRGB 标记，体积较大。'}
        </p>
        <div className="mt-2 rounded-lg bg-[#fff8ef] px-2.5 py-2 text-[11px] leading-relaxed text-[#7d522d]">
          <strong>驱动提示：</strong>{profile.driverTips[0]}
        </div>
      </section>

      {/* 手帐 5×7cm 尺寸预设 */}
      <section className="rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-[13px] font-bold text-[#2f2a24]">手帐照片尺寸</h3>
          <span className="rounded-full bg-[#fdf2ed] px-2 py-0.5 text-[11px] font-semibold text-[#b85d3b]">
            5×7cm 格子
          </span>
        </div>

        <div className="mb-3 grid grid-cols-1 gap-1.5">
          {(Object.keys(SIZE_PRESETS) as SizePresetKey[]).map((key) => {
            const p = SIZE_PRESETS[key];
            const active = activePreset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectPreset(key)}
                className={`rounded-lg border px-3 py-2 text-left transition ${
                  active
                    ? 'border-[#b85d3b] bg-[#fdf2ed] ring-1 ring-[#b85d3b]'
                    : 'border-[#e5dfd5] bg-white'
                }`}
              >
                <div className="text-[13px] font-semibold text-[#2f2a24]">{p.label}</div>
                <div className="mt-0.5 text-[11px] text-[#756c61]">{p.desc}</div>
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          <div>
            <div className="mb-0.5 flex justify-between text-[12.5px]">
              <span>横图宽度</span>
              <span className="font-semibold text-[#b85d3b] tabular-nums">
                {(settings.landscapeWidthMm / 10).toFixed(1)} cm
              </span>
            </div>
            <input
              type="range"
              min={25}
              max={50}
              step={1}
              value={settings.landscapeWidthMm}
              onChange={(e) => onChange({ landscapeWidthMm: Number(e.target.value) }, true)}
              className="h-7 w-full"
            />
          </div>

          <div>
            <div className="mb-0.5 flex justify-between text-[12.5px]">
              <span>竖图高度</span>
              <span className="font-semibold text-[#b85d3b] tabular-nums">
                {(settings.portraitHeightMm / 10).toFixed(1)} cm
              </span>
            </div>
            <input
              type="range"
              min={25}
              max={65}
              step={1}
              value={settings.portraitHeightMm}
              onChange={(e) => onChange({ portraitHeightMm: Number(e.target.value) }, true)}
              className="h-7 w-full"
            />
          </div>

          <div>
            <div className="mb-0.5 flex justify-between text-[12.5px]">
              <span>方图边长</span>
              <span className="font-semibold text-[#b85d3b] tabular-nums">
                {(settings.squareSizeMm / 10).toFixed(1)} cm
              </span>
            </div>
            <input
              type="range"
              min={25}
              max={50}
              step={1}
              value={settings.squareSizeMm}
              onChange={(e) => onChange({ squareSizeMm: Number(e.target.value) }, true)}
              className="h-7 w-full"
            />
          </div>
        </div>
      </section>

      {/* 排版算法与裁剪辅助 */}
      <section className="rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3.5">
        <h3 className="mb-2.5 text-[13px] font-bold text-[#2f2a24]">排布方式与裁剪线</h3>

        <div className="mb-3 grid grid-cols-2 gap-1.5">
          {(
            [
              ['maxrects', '剪刀省纸混排'],
              ['shelf', '裁纸刀齐行'],
            ] as [PackMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ packMode: mode })}
              className={`min-h-[38px] rounded-lg border text-[12px] font-semibold ${
                settings.packMode === mode
                  ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                  : 'border-[#e5dfd5] bg-white text-[#2f2a24]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          <div>
            <div className="mb-0.5 flex justify-between text-[12.5px]">
              <span>贴纸白边</span>
              <span className="font-semibold text-[#b85d3b] tabular-nums">
                {settings.stickerBorderMm} mm
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={0.5}
              value={settings.stickerBorderMm}
              onChange={(e) => onChange({ stickerBorderMm: Number(e.target.value) })}
              className="h-7 w-full"
            />
          </div>

          <div>
            <div className="mb-0.5 flex justify-between text-[12.5px]">
              <span>贴纸间距（剪刀缝）</span>
              <span className="font-semibold text-[#b85d3b] tabular-nums">
                {settings.gapMm} mm
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={settings.gapMm}
              onChange={(e) => onChange({ gapMm: Number(e.target.value) })}
              className="h-7 w-full"
            />
          </div>

          <div>
            <div className="mb-1 text-[12.5px]">裁剪辅助线</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['dashed', '虚线框'],
                  ['corners', '角标线'],
                  ['none', '无'],
                ] as [GuideStyle, string][]
              ).map(([style, label]) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => onChange({ guideStyle: style })}
                  className={`min-h-[36px] rounded-lg border text-[12px] font-semibold ${
                    settings.guideStyle === style
                      ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                      : 'border-[#e5dfd5] bg-white text-[#2f2a24]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-3 space-y-1.5 text-[12.5px]">
          <label className="flex cursor-pointer items-center justify-between py-1">
            <span>允许自动旋转 90° 省纸</span>
            <input
              type="checkbox"
              checked={settings.autoRotate}
              onChange={(e) => onChange({ autoRotate: e.target.checked })}
              className="h-5 w-5 accent-[#b85d3b]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between py-1">
            <span>智能紧凑排序（塞更多图）</span>
            <input
              type="checkbox"
              checked={settings.compactSort}
              onChange={(e) => onChange({ compactSort: e.target.checked })}
              className="h-5 w-5 accent-[#b85d3b]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between py-1">
            <span>白边印极小拍摄日期（EXIF）</span>
            <input
              type="checkbox"
              checked={settings.showDateStamp}
              onChange={(e) => onChange({ showDateStamp: e.target.checked })}
              className="h-5 w-5 accent-[#b85d3b]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between py-1">
            <span>页眉印 5cm 校准尺</span>
            <input
              type="checkbox"
              checked={settings.showRuler}
              onChange={(e) => onChange({ showRuler: e.target.checked })}
              className="h-5 w-5 accent-[#b85d3b]"
            />
          </label>
        </div>
      </section>

      {/* 打印画质微调 */}
      <section className="rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3.5">
        <h3 className="mb-2.5 text-[13px] font-bold text-[#2f2a24]">印刷画质微调（WASM）</h3>

        <div className="mb-2.5">
          <div className="mb-1 text-[12px] text-[#756c61]">打印输出锐化（抵消小图缩放发软）</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['none', '关闭'],
                ['glossy', '光面相纸'],
                ['matte', '哑光贴纸'],
              ] as [SharpenLevel, string][]
            ).map(([lvl, label]) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onChange({ sharpen: lvl })}
                className={`min-h-[36px] rounded-lg border text-[12px] font-semibold ${
                  settings.sharpen === lvl
                    ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                    : 'border-[#e5dfd5] bg-white text-[#2f2a24]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[12px] text-[#756c61]">哑光贴纸暗部提亮补偿</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['none', '关闭'],
                ['mild', '轻微 +5%'],
                ['medium', '适中 +10%'],
              ] as [ShadowLiftLevel, string][]
            ).map(([lvl, label]) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onChange({ shadowLift: lvl })}
                className={`min-h-[36px] rounded-lg border text-[12px] font-semibold ${
                  settings.shadowLift === lvl
                    ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                    : 'border-[#e5dfd5] bg-white text-[#2f2a24]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
