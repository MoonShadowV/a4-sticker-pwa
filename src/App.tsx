import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { ExportModal } from './components/ExportModal.tsx';
import { JournalMockup } from './components/JournalMockup.tsx';
import { PagePreview } from './components/PagePreview.tsx';
import { SettingsPanel } from './components/SettingsPanel.tsx';
import {
  clearDraftPhotos,
  deleteDraftPhoto,
  loadDraftPhotos,
  saveDraftPhoto,
} from './core/draftStore.ts';
import { readExifDate } from './core/exifDate.ts';
import { createThumbnailFromFile, generateExportPages } from './core/exportManager.ts';
import { packPages } from './core/layoutEngine.ts';
import { DEFAULT_SETTINGS, PRINTER_PROFILES, SIZE_PRESETS } from './core/printerProfiles.ts';
import type {
  ExportPageResult,
  ExportProgress,
  LayoutSettings,
  PhotoRecord,
  SizePresetKey,
} from './core/types.ts';

const SETTINGS_KEY = 'a4-sticker-pwa-settings-v1';

function loadSavedSettings(): LayoutSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<LayoutSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [settings, setSettings] = useState<LayoutSettings>(loadSavedSettings);
  const [activePreset, setActivePreset] = useState<SizePresetKey | null>('standard');
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'preview' | 'settings'>('preview');
  const [loadingDraft, setLoadingDraft] = useState(true);
  const [importing, setImporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportResults, setExportResults] = useState<ExportPageResult[] | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState<(() => void) | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const orderCounterRef = useRef(1);
  const photosRef = useRef<PhotoRecord[]>([]);
  photosRef.current = photos;

  const showToast = useCallback((msg: string, ms = 3600) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  // 注册 PWA Service Worker（使用 prompt 模式避免 iOS 无限刷新死循环）
  useEffect(() => {
    const updateSW = registerSW({
      onNeedRefresh() {
        setUpdateAvailable(() => () => updateSW(true));
      },
      onOfflineReady() {
        showToast('离线资源已缓存，下次断网也能直接打开使用', 3200);
      },
    });
  }, [showToast]);

  // 持久化配置
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // 忽略存储限制错误
    }
  }, [settings]);

  // 启动时恢复 IndexedDB 草稿（防止 iOS 切后台被杀进程丢照片）
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const entries = await loadDraftPhotos();
      if (cancelled || entries.length === 0) {
        setLoadingDraft(false);
        return;
      }

      const restored: PhotoRecord[] = [];
      let maxOrder = 0;
      for (const entry of entries) {
        try {
          const thumb = await createThumbnailFromFile(entry.blob);
          restored.push({
            id: entry.id,
            name: entry.name,
            file: entry.blob,
            thumbUrl: thumb.thumbUrl,
            naturalW: entry.naturalW || thumb.naturalW,
            naturalH: entry.naturalH || thumb.naturalH,
            exifDate: entry.exifDate,
            customScale: entry.customScale,
            manualRotate: entry.manualRotate,
            copies: entry.copies,
            order: entry.order,
          });
          maxOrder = Math.max(maxOrder, entry.order);
        } catch {
          // 跳过损坏草稿项
        }
      }
      if (!cancelled) {
        orderCounterRef.current = maxOrder + 1;
        setPhotos(restored);
        if (restored.length > 0) {
          setSelectedId(restored[0].id);
          showToast(`已自动恢复上次未完成的 ${restored.length} 张照片草稿`);
        }
        setLoadingDraft(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // 卸载时释放缩略图 URL
  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        URL.revokeObjectURL(p.thumbUrl);
      }
    };
  }, []);

  const packed = useMemo(() => packPages(photos, settings), [photos, settings]);
  const selectedPhoto = useMemo(
    () => photos.find((p) => p.id === selectedId) ?? null,
    [photos, selectedId]
  );

  const handleSettingsChange = useCallback(
    (patch: Partial<LayoutSettings>, clearPreset = false) => {
      setSettings((prev) => ({ ...prev, ...patch }));
      if (clearPreset) setActivePreset(null);
    },
    []
  );

  const handleSelectPreset = useCallback((key: SizePresetKey) => {
    const p = SIZE_PRESETS[key];
    setActivePreset(key);
    setSettings((prev) => ({
      ...prev,
      landscapeWidthMm: p.landscapeWidthMm,
      portraitHeightMm: p.portraitHeightMm,
      squareSizeMm: p.squareSizeMm,
    }));
  }, []);

  const handleImportFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      const files = Array.from(fileList).filter(
        (f) =>
          (f.type && f.type.startsWith('image/')) ||
          /\.(jpe?g|png|webp|gif|heic|heif|bmp|avif)$/i.test(f.name)
      );
      if (files.length === 0) {
        showToast('未检测到图片文件，请选择照片（支持 HEIC / JPG / PNG）');
        return;
      }

      setImporting(true);
      let added = 0;
      let failed = 0;
      const batch: PhotoRecord[] = [];

      for (const file of files) {
        try {
          const [thumb, exifDate] = await Promise.all([
            createThumbnailFromFile(file),
            readExifDate(file),
          ]);
          const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const order = orderCounterRef.current++;
          const rec: PhotoRecord = {
            id,
            name: file.name || `照片_${order}`,
            file,
            thumbUrl: thumb.thumbUrl,
            naturalW: thumb.naturalW,
            naturalH: thumb.naturalH,
            exifDate,
            customScale: 1,
            manualRotate: false,
            copies: 1,
            order,
          };
          batch.push(rec);
          void saveDraftPhoto({
            id: rec.id,
            name: rec.name,
            blob: file,
            naturalW: rec.naturalW,
            naturalH: rec.naturalH,
            exifDate: rec.exifDate,
            customScale: rec.customScale,
            manualRotate: rec.manualRotate,
            copies: rec.copies,
            order: rec.order,
          });
          added++;
        } catch {
          failed++;
        }
      }

      setImporting(false);
      if (batch.length > 0) {
        setPhotos((prev) => [...prev, ...batch]);
        setSelectedId((prev) => prev ?? batch[0].id);
        setMobileTab('preview');
      }

      if (failed > 0) {
        showToast(
          `已导入 ${added} 张，${failed} 张解码失败（若为 iPhone HEIC 原图，请在 Safari 浏览器中打开）`,
          5200
        );
      } else {
        showToast(`已导入 ${added} 张照片并自动排入 A4`);
      }
    },
    [showToast]
  );

  const handleGenerateDemo = useCallback(async () => {
    setImporting(true);
    const specs: [number, number][] = [
      [1600, 1200], [1800, 1200], [1200, 1600], [1200, 1850], [1400, 1400],
      [1600, 1200], [1200, 1600], [1800, 1200], [1200, 1920], [1600, 1200],
      [1200, 1600], [1400, 1400], [1600, 1120], [1120, 1600], [1600, 1200],
      [1200, 1600], [1800, 1200], [1200, 1900], [1400, 1400], [1600, 1200],
      [1200, 1600], [1700, 1200], [1200, 1650], [1600, 1200], [1200, 1600],
      [1400, 1400], [1600, 1200], [1200, 1600],
    ];
    const palettes = [
      ['#e8b4a0', '#f6dfd6'],
      ['#a7c4b5', '#dcebe3'],
      ['#b9c5dc', '#e3e9f4'],
      ['#e2c68d', '#f5ebd3'],
      ['#cbb7d4', '#ece3f1'],
      ['#d4a99a', '#f0dfd8'],
    ];
    const labels = ['早安咖啡', '晚霞散步', '书桌一角', '周末面包', '雨天猫猫', '花店路过', '读书摘录'];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const batch: PhotoRecord[] = [];

    if (ctx) {
      for (let i = 0; i < specs.length; i++) {
        const [w, h] = specs[i];
        canvas.width = w;
        canvas.height = h;
        const pal = palettes[i % palettes.length];
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, pal[0]);
        grad.addColorStop(1, pal[1]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.arc(w * 0.28, h * 0.34, Math.min(w, h) * 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(47,42,36,0.75)';
        ctx.font = `bold ${Math.round(Math.min(w, h) * 0.08)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`Day ${i + 1} · ${labels[i % labels.length]}`, w / 2, h / 2);

        const blob = await new Promise<Blob>((res) =>
          canvas.toBlob((b) => res(b!), 'image/jpeg', 0.9)
        );
        const thumb = await createThumbnailFromFile(blob);
        const id = `demo-${Date.now()}-${i}`;
        const order = orderCounterRef.current++;
        const day = String((i % 28) + 1).padStart(2, '0');
        const rec: PhotoRecord = {
          id,
          name: `示例_${i + 1}.jpg`,
          file: blob,
          thumbUrl: thumb.thumbUrl,
          naturalW: w,
          naturalH: h,
          exifDate: `2026.12.${day}`,
          customScale: 1,
          manualRotate: false,
          copies: 1,
          order,
        };
        batch.push(rec);
        void saveDraftPhoto({
          id: rec.id,
          name: rec.name,
          blob,
          naturalW: rec.naturalW,
          naturalH: rec.naturalH,
          exifDate: rec.exifDate,
          customScale: rec.customScale,
          manualRotate: rec.manualRotate,
          copies: rec.copies,
          order: rec.order,
        });
      }
    }
    canvas.width = 1;
    canvas.height = 1;

    setImporting(false);
    setPhotos((prev) => [...prev, ...batch]);
    if (batch.length > 0) setSelectedId((prev) => prev ?? batch[0].id);
    setMobileTab('preview');
    showToast('已生成 28 张横/竖/方混排示例图');
  }, [showToast]);

  const handleUpdatePhoto = useCallback(
    (
      id: string,
      patch: Partial<Pick<PhotoRecord, 'customScale' | 'manualRotate' | 'copies'>>
    ) => {
      setPhotos((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const updated = { ...p, ...patch };
          void saveDraftPhoto({
            id: updated.id,
            name: updated.name,
            blob: updated.file,
            naturalW: updated.naturalW,
            naturalH: updated.naturalH,
            exifDate: updated.exifDate,
            customScale: updated.customScale,
            manualRotate: updated.manualRotate,
            copies: updated.copies,
            order: updated.order,
          });
          return updated;
        })
      );
    },
    []
  );

  const handleDeletePhoto = useCallback((id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.thumbUrl);
      const next = prev.filter((p) => p.id !== id);
      setSelectedId((cur) => (cur === id ? next[0]?.id ?? null : cur));
      return next;
    });
    void deleteDraftPhoto(id);
  }, []);

  const handleClearAll = useCallback(() => {
    for (const p of photos) URL.revokeObjectURL(p.thumbUrl);
    setPhotos([]);
    setSelectedId(null);
    void clearDraftPhotos();
    showToast('已清空本次草稿');
  }, [photos, showToast]);

  const handleExport = useCallback(async () => {
    if (packed.pages.length === 0) return;
    try {
      const results = await generateExportPages(packed, settings, (p) => {
        setExportProgress(p);
      });
      setExportResults(results);
    } catch (err) {
      showToast(
        `生成失败：${err instanceof Error ? err.message : '未知错误'}`,
        5500
      );
    } finally {
      setExportProgress(null);
    }
  }, [packed, settings, showToast]);

  const handleCloseExport = useCallback(() => {
    if (exportResults) {
      for (const r of exportResults) URL.revokeObjectURL(r.url);
    }
    setExportResults(null);
  }, [exportResults]);

  const triggerPickFiles = () => fileInputRef.current?.click();

  const currentProfile = PRINTER_PROFILES[settings.printerMode];

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f1ec] lg:h-screen lg:flex-row lg:overflow-hidden">
      {/* iOS Safari 兼容的离屏文件选择控件 */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          void handleImportFiles(e.target.files);
          e.target.value = '';
        }}
        style={{ position: 'fixed', left: '-9999px', top: 0, width: 1, height: 1, opacity: 0 }}
      />

      {/* 桌面端左侧栏 / 手机端「设置」标签页 */}
      <aside
        className={`border-[#e5dfd5] bg-white lg:flex lg:w-[356px] lg:shrink-0 lg:flex-col lg:border-r ${
          mobileTab === 'settings' ? 'flex flex-1 flex-col' : 'hidden lg:flex'
        }`}
      >
        <div className="border-b border-[#e5dfd5] bg-[#fffcf8] px-4 py-3.5 pt-safe">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[17px] font-bold text-[#2f2a24]">手帐 A4 贴纸排版</h1>
            <span className="rounded-full bg-[#fdf2ed] px-2 py-0.5 text-[11px] font-semibold text-[#b85d3b]">
              L8168 · 离线 PWA
            </span>
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-[#756c61]">
            纯图像 Lanczos3 + MozJPEG 4:4:4 管线，无 PDF、无页脚，直写 360/300 DPI 与 sRGB ICC。
          </p>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3.5 pb-28 lg:pb-8">
          {selectedPhoto && (
            <JournalMockup
              photo={selectedPhoto}
              settings={settings}
              onUpdate={handleUpdatePhoto}
              onDelete={handleDeletePhoto}
            />
          )}
          <SettingsPanel
            settings={settings}
            activePreset={activePreset}
            onChange={handleSettingsChange}
            onSelectPreset={handleSelectPreset}
          />
        </div>
      </aside>

      {/* 主区域 */}
      <main className="flex min-w-0 flex-1 flex-col lg:h-screen">
        {/* 顶部状态栏 */}
        <header className="sticky top-0 z-20 border-b border-[#e5dfd5] bg-white/95 px-3.5 py-2.5 pt-safe backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-bold text-[#2f2a24] lg:hidden">手帐排版</span>
              <span className="rounded-full border border-[#e5dfd5] bg-[#faf8f5] px-2.5 py-1 text-[12px] font-semibold text-[#2f2a24] tabular-nums">
                {packed.totalStickers} 张 · {packed.pages.length} 页 A4
                {packed.pages.length > 0 ? ` · ${packed.avgUtilPercent}%` : ''}
              </span>
              <span className="hidden rounded-full bg-[#fdf2ed] px-2.5 py-1 text-[11.5px] font-semibold text-[#b85d3b] sm:inline">
                {currentProfile.shortLabel} · {settings.targetPpi} PPI
              </span>
              {packed.lowResCount > 0 && (
                <span className="rounded-full bg-[#fff2e8] px-2 py-0.5 text-[11px] font-semibold text-[#b54708]">
                  {packed.lowResCount} 张偏糊
                </span>
              )}
            </div>

            <div className="hidden items-center gap-2 lg:flex">
              <button
                type="button"
                onClick={triggerPickFiles}
                disabled={importing}
                className="min-h-[38px] rounded-lg border border-[#d3c9ba] bg-white px-3.5 text-[13px] font-semibold text-[#2f2a24]"
              >
                + 添加照片
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                disabled={photos.length === 0}
                className="min-h-[38px] rounded-lg border border-[#d3c9ba] bg-white px-3 text-[13px] font-semibold text-[#756c61] disabled:opacity-40"
              >
                清空草稿
              </button>
              <button
                type="button"
                onClick={() => void handleExport()}
                disabled={photos.length === 0 || !!exportProgress}
                className="min-h-[38px] rounded-lg bg-[#b85d3b] px-4 text-[13px] font-semibold text-white disabled:opacity-45"
              >
                生成 L8168 成品图
              </button>
            </div>
          </div>

          {/* 手机端分段切换 */}
          <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg bg-[#f4f1ec] p-1 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileTab('preview')}
              className={`min-h-[36px] rounded-md text-[13px] font-semibold transition ${
                mobileTab === 'preview' ? 'bg-white text-[#2f2a24] shadow-sm' : 'text-[#756c61]'
              }`}
            >
              排版预览（{packed.pages.length} 页）
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('settings')}
              className={`min-h-[36px] rounded-md text-[13px] font-semibold transition ${
                mobileTab === 'settings' ? 'bg-white text-[#2f2a24] shadow-sm' : 'text-[#756c61]'
              }`}
            >
              打印与尺寸设置
            </button>
          </div>
        </header>

        {/* 预览工作区 */}
        <div
          className={`flex-1 overflow-y-auto px-3 py-4 pb-28 lg:px-6 lg:py-6 lg:pb-10 ${
            mobileTab === 'preview' ? 'flex flex-col items-center gap-6' : 'hidden lg:flex lg:flex-col lg:items-center lg:gap-6'
          }`}
        >
          {loadingDraft ? (
            <div className="my-auto text-[13.5px] text-[#756c61]">正在恢复本地草稿…</div>
          ) : photos.length === 0 ? (
            <div className="my-auto w-full max-w-[520px] rounded-2xl border-2 border-dashed border-[#d3c9ba] bg-white px-5 py-9 text-center shadow-sm">
              <div className="mb-2 text-4xl">📷</div>
              <h2 className="text-[18px] font-bold text-[#2f2a24]">
                在 iPhone 相册选照片，本地生成 L8168 成品图
              </h2>
              <p className="mt-2 text-[13px] leading-relaxed text-[#756c61]">
                照片 100% 在手机本地处理，绝不上传任何服务器。<br />
                按真实 <strong>360 PPI</strong> 高质量重采样 + <strong>MozJPEG 4:4:4</strong> 编码，告别 PDF、告别页脚、告别几十 MB 臃肿原图。
              </p>

              <div className="mt-5 flex flex-col justify-center gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={triggerPickFiles}
                  disabled={importing}
                  className="min-h-[46px] rounded-xl bg-[#b85d3b] px-5 text-[14.5px] font-semibold text-white"
                >
                  {importing ? '正在导入…' : '选择照片（支持一次多选）'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleGenerateDemo()}
                  disabled={importing}
                  className="min-h-[46px] rounded-xl border border-[#d3c9ba] bg-[#faf8f5] px-4 text-[14px] font-semibold text-[#2f2a24]"
                >
                  生成 28 张示例图体验
                </button>
              </div>

              <div className="mt-5 rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3 text-left text-[12px] leading-relaxed text-[#756c61]">
                <strong className="text-[#2f2a24]">添加到主屏幕离线使用：</strong>
                <br />
                在 Safari 点底部「分享」→「添加到主屏幕」，以后断网也能从桌面图标秒开，且切后台不会丢失选好的照片草稿。
              </div>
            </div>
          ) : (
            <>
              {/* 手机端选中单张后直接在预览区顶部展示微调卡 */}
              {selectedPhoto && (
                <div className="w-full max-w-[680px] lg:hidden">
                  <JournalMockup
                    photo={selectedPhoto}
                    settings={settings}
                    onUpdate={handleUpdatePhoto}
                    onDelete={handleDeletePhoto}
                  />
                </div>
              )}

              {packed.pages.map((page) => (
                <PagePreview
                  key={page.pageNum}
                  page={page}
                  totalPages={packed.pages.length}
                  settings={settings}
                  marginMm={packed.marginMm}
                  selectedId={selectedId}
                  onSelect={(id) => setSelectedId(id)}
                  onDelete={handleDeletePhoto}
                />
              ))}

              <div className="w-full max-w-[680px] text-center">
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-[12.5px] font-medium text-[#756c61] underline lg:hidden"
                >
                  清空本次全部草稿（{photos.length} 张）
                </button>
              </div>
            </>
          )}
        </div>
      </main>

      {/* 手机端底部固定操作栏 */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#e5dfd5] bg-white/95 px-3 pt-2.5 pb-safe backdrop-blur lg:hidden">
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={triggerPickFiles}
            disabled={importing || !!exportProgress}
            className="min-h-[46px] flex-1 rounded-xl border border-[#d3c9ba] bg-[#faf8f5] text-[14.5px] font-semibold text-[#2f2a24] disabled:opacity-45"
          >
            {importing ? '导入中…' : '+ 选照片'}
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={photos.length === 0 || !!exportProgress}
            className="min-h-[46px] flex-[1.5] rounded-xl bg-[#b85d3b] text-[14.5px] font-semibold text-white disabled:opacity-45"
          >
            生成 L8168 成品图
          </button>
        </div>
      </div>

      {/* 导出进度遮罩 */}
      {exportProgress && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-[360px] rounded-2xl bg-white p-5 text-center shadow-2xl">
            <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-3 border-[#f0e2d0] border-t-[#b85d3b]" />
            <div className="text-[14.5px] font-bold text-[#2f2a24]">正在本地精修出片</div>
            <p className="mt-1.5 text-[12.5px] text-[#756c61]">{exportProgress.message}</p>
            <p className="mt-2 text-[11px] text-[#9b9081]">全程在手机本地运行，请勿锁屏</p>
          </div>
        </div>
      )}

      {/* 导出结果弹窗 */}
      {exportResults && (
        <ExportModal
          pages={exportResults}
          printerMode={settings.printerMode}
          onClose={handleCloseExport}
        />
      )}

      {/* PWA 新版本更新提示 */}
      {updateAvailable && (
        <div className="fixed top-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#2f2a24] px-4 py-2 text-[12.5px] text-white shadow-lg">
          <span>发现新版本</span>
          <button
            type="button"
            onClick={() => updateAvailable()}
            className="rounded-full bg-[#b85d3b] px-3 py-1 text-[12px] font-semibold text-white"
          >
            立即更新
          </button>
        </div>
      )}

      {/* 轻量 Toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-xl bg-[#2f2a24]/95 px-4 py-2.5 text-center text-[13px] text-white shadow-lg lg:bottom-6">
          {toast}
        </div>
      )}
    </div>
  );
}
