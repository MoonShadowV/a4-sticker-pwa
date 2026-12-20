import { useState } from 'react';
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

export type PanelTab = 'size' | 'style' | 'print';

interface SettingsPanelProps {
  section: PanelTab;
  settings: LayoutSettings;
  activePreset: SizePresetKey | null;
  onChange: (patch: Partial<LayoutSettings>, clearPreset?: boolean) => void;
  onSelectPreset: (key: SizePresetKey) => void;
}

export function SettingsPanel({
  section,
  settings,
  activePreset,
  onChange,
  onSelectPreset,
}: SettingsPanelProps) {
  const [showCustomSizes, setShowCustomSizes] = useState(false);
  const [showAdvancedPrint, setShowAdvancedPrint] = useState(false);

  if (section === 'size') {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {(['compact', 'standard', 'large'] as SizePresetKey[]).map((key) => {
            const p = SIZE_PRESETS[key];
            const active = activePreset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectPreset(key)}
                className={`flex min-h-[68px] flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition ${
                  active
                    ? 'border-[#b85d3b] bg-[#fcf1ec] ring-1 ring-[#b85d3b]'
                    : 'border-[#e5dfd5] bg-[#faf8f5]'
                }`}
              >
                <span className="text-[13.5px] font-bold text-[#2c2721]">{p.shortLabel}</span>
                <span className="mt-1 text-[10.5px] leading-tight text-[#766d62]">
                  {key === 'compact' ? '4.0×3.8cm' : key === 'standard' ? '4.5×4.2cm' : '4.8×4.6cm'}
                </span>
              </button>
            );
          })}
        </div>

        <p className="rounded-lg bg-[#faf8f5] px-3 py-2 text-[12px] text-[#766d62]">
          {activePreset
            ? SIZE_PRESETS[activePreset].desc
            : `当前自定义：横宽 ${(settings.landscapeWidthMm / 10).toFixed(1)}cm · 竖高 ${(settings.portraitHeightMm / 10).toFixed(1)}cm · 方图 ${(settings.squareSizeMm / 10).toFixed(1)}cm`}
        </p>

        <button
          type="button"
          onClick={() => setShowCustomSizes((v) => !v)}
          className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[#e5dfd5] bg-white px-3.5 text-[13px] font-semibold text-[#4f4840]"
        >
          <span>自定义横 / 竖 / 方尺寸</span>
          <span className="text-[#968b7c]">{showCustomSizes ? '收起' : '展开'}</span>
        </button>

        {showCustomSizes && (
          <div className="space-y-3 rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3.5">
            <div>
              <div className="mb-1 flex justify-between text-[12.5px]">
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
                className="h-8 w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[12.5px]">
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
                className="h-8 w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[12.5px]">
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
                className="h-8 w-full"
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  if (section === 'style') {
    return (
      <div className="space-y-3">
        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-[#766d62]">排布方式</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['maxrects', '剪刀省纸混排', '最省贴纸'],
                ['shelf', '裁纸刀齐行', '适合直切'],
              ] as [PackMode, string, string][]
            ).map(([mode, title, sub]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChange({ packMode: mode })}
                className={`min-h-[54px] rounded-xl border px-3 py-2 text-center transition ${
                  settings.packMode === mode
                    ? 'border-[#b85d3b] bg-[#fcf1ec] ring-1 ring-[#b85d3b]'
                    : 'border-[#e5dfd5] bg-[#faf8f5]'
                }`}
              >
                <div className="text-[13px] font-bold text-[#2c2721]">{title}</div>
                <div className="text-[10.5px] text-[#766d62]">{sub}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3">
          <div>
            <div className="mb-0.5 flex justify-between text-[12px]">
              <span>贴纸白边</span>
              <span className="font-semibold text-[#b85d3b] tabular-nums">
                {settings.stickerBorderMm}mm
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={0.5}
              value={settings.stickerBorderMm}
              onChange={(e) => onChange({ stickerBorderMm: Number(e.target.value) })}
              className="h-8 w-full"
            />
          </div>

          <div>
            <div className="mb-0.5 flex justify-between text-[12px]">
              <span>裁剪间距</span>
              <span className="font-semibold text-[#b85d3b] tabular-nums">{settings.gapMm}mm</span>
            </div>
            <input
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={settings.gapMm}
              onChange={(e) => onChange({ gapMm: Number(e.target.value) })}
              className="h-8 w-full"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-[#766d62]">裁剪辅助线</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['dashed', '虚线框'],
                ['corners', '角标线'],
                ['none', '不显示'],
              ] as [GuideStyle, string][]
            ).map(([style, label]) => (
              <button
                key={style}
                type="button"
                onClick={() => onChange({ guideStyle: style })}
                className={`min-h-[40px] rounded-xl border text-[12.5px] font-semibold ${
                  settings.guideStyle === style
                    ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                    : 'border-[#e5dfd5] bg-[#faf8f5] text-[#2c2721]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-[#eee8de] rounded-xl border border-[#e5dfd5] bg-[#faf8f5] px-3.5 text-[13px]">
          <label className="flex min-h-[44px] cursor-pointer items-center justify-between">
            <span>自动旋转 90° 更省纸</span>
            <input
              type="checkbox"
              checked={settings.autoRotate}
              onChange={(e) => onChange({ autoRotate: e.target.checked })}
              className="h-5 w-5 accent-[#b85d3b]"
            />
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center justify-between">
            <span>紧凑排序（塞进更多照片）</span>
            <input
              type="checkbox"
              checked={settings.compactSort}
              onChange={(e) => onChange({ compactSort: e.target.checked })}
              className="h-5 w-5 accent-[#b85d3b]"
            />
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center justify-between">
            <span>白边印极小拍摄日期</span>
            <input
              type="checkbox"
              checked={settings.showDateStamp}
              onChange={(e) => onChange({ showDateStamp: e.target.checked })}
              className="h-5 w-5 accent-[#b85d3b]"
            />
          </label>
        </div>
      </div>
    );
  }

  // section === 'print'
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2">
        {(['l8168-3mm', 'l8168-borderless', 'generic-5mm', 'custom'] as PrinterMode[]).map((mode) => {
          const p = PRINTER_PROFILES[mode];
          const active = settings.printerMode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ printerMode: mode })}
              className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                active
                  ? 'border-[#b85d3b] bg-[#fcf1ec] ring-1 ring-[#b85d3b]'
                  : 'border-[#e5dfd5] bg-[#faf8f5]'
              }`}
            >
              <div className="text-[13px] font-bold text-[#2c2721]">{p.label}</div>
              <div className="mt-0.5 text-[11.5px] text-[#766d62]">{p.summary}</div>
            </button>
          );
        })}
      </div>

      {settings.printerMode === 'custom' && (
        <div className="rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3">
          <div className="mb-1 flex justify-between text-[12.5px]">
            <span>四边安全边距</span>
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
            className="h-8 w-full"
          />
        </div>
      )}

      <button
        type="button"
        onClick={() => setShowAdvancedPrint((v) => !v)}
        className="flex min-h-[42px] w-full items-center justify-between rounded-xl border border-[#e5dfd5] bg-white px-3.5 text-[13px] font-semibold text-[#4f4840]"
      >
        <span>画质与进阶选项（默认已调至最优）</span>
        <span className="text-[#968b7c]">{showAdvancedPrint ? '收起' : '展开'}</span>
      </button>

      {showAdvancedPrint && (
        <div className="space-y-3 rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <div className="mb-1 text-[11.5px] text-[#766d62]">输出清晰度</div>
              <div className="grid grid-cols-2 gap-1.5">
                {([360, 300] as TargetPpi[]).map((ppi) => (
                  <button
                    key={ppi}
                    type="button"
                    onClick={() => onChange({ targetPpi: ppi })}
                    className={`min-h-[38px] rounded-lg border text-[12px] font-semibold ${
                      settings.targetPpi === ppi
                        ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                        : 'border-[#e5dfd5] bg-white text-[#2c2721]'
                    }`}
                  >
                    {ppi === 360 ? '极致 360' : '轻快 300'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1 text-[11.5px] text-[#766d62]">图片格式</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(['jpeg', 'png'] as ExportFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onChange({ exportFormat: fmt })}
                    className={`min-h-[38px] rounded-lg border text-[12px] font-semibold ${
                      settings.exportFormat === fmt
                        ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                        : 'border-[#e5dfd5] bg-white text-[#2c2721]'
                    }`}
                  >
                    {fmt === 'jpeg' ? 'JPG' : 'PNG'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 text-[11.5px] text-[#766d62]">纸面清晰度增强</div>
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
                  className={`min-h-[38px] rounded-lg border text-[12px] font-semibold ${
                    settings.sharpen === lvl
                      ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                      : 'border-[#e5dfd5] bg-white text-[#2c2721]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 text-[11.5px] text-[#766d62]">防印偏暗补偿（适合哑光贴纸）</div>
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
                  className={`min-h-[38px] rounded-lg border text-[12px] font-semibold ${
                    settings.shadowLift === lvl
                      ? 'border-[#b85d3b] bg-[#b85d3b] text-white'
                      : 'border-[#e5dfd5] bg-white text-[#2c2721]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex min-h-[42px] cursor-pointer items-center justify-between border-t border-[#e5dfd5] pt-2 text-[12.5px]">
            <span>页眉印 5cm 比例校准尺</span>
            <input
              type="checkbox"
              checked={settings.showRuler}
              onChange={(e) => onChange({ showRuler: e.target.checked })}
              className="h-5 w-5 accent-[#b85d3b]"
            />
          </label>
        </div>
      )}
    </div>
  );
}
