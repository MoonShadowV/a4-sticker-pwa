import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { ExportModal } from './components/ExportModal.tsx';
import { HelpModal } from './components/HelpModal.tsx';
import { JournalMockup } from './components/JournalMockup.tsx';
import { PagePreview } from './components/PagePreview.tsx';
import { SettingsPanel, type PanelTab } from './components/SettingsPanel.tsx';
import {
  clearDraftPhotos,
  deleteDraftPhoto,
  loadDraftPhotos,
  saveDraftPhoto,
} from './core/draftStore.ts';
import { readExifDate } from './core/exifDate.ts';
import { createThumbnailFromFile, generateExportPages } from './core/exportManager.ts';
import { findFitFewerPagesAdjustment, packPages } from './core/layoutEngine.ts';
import { DEFAULT_SETTINGS, SIZE_PRESETS } from './core/printerProfiles.ts';
import type {
  ExportPageResult,
  ExportProgress,
  LayoutSettings,
  PhotoRecord,
  SizePresetKey,
} from './core/types.ts';

const SETTINGS_KEY = 'a4-sticker-pwa-settings-v1';

type SheetKind = 'photos' | 'size' | 'style' | 'print' | 'photo-edit';

interface UndoPayload {
  message: string;
  items: PhotoRecord[];
  wasClearAll: boolean;
  prevSelectedId: string | null;
}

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

function persistPhotoRecord(rec: PhotoRecord): void {
  void saveDraftPhoto({
    id: rec.id,
    name: rec.name,
    blob: rec.file,
    naturalW: rec.naturalW,
    naturalH: rec.naturalH,
    exifDate: rec.exifDate,
    customScale: rec.customScale,
    manualRotate: rec.manualRotate,
    copies: rec.copies,
    order: rec.order,
  });
}

function TabIcon({ kind }: { kind: 'photos' | 'size' | 'style' | 'print' }) {
  if (kind === 'photos') {
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <circle cx="9" cy="9.5" r="1.5" />
        <path d="M21 15l-4.5-4.5L9 18" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'size') {
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="8.5" y="8.5" width="7" height="7" rx="1" />
      </svg>
    );
  }
  if (kind === 'style') {
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
        <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
        <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
        <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M6 9V4h12v5M6 18H4a1 1 0 01-1-1v-6a2 2 0 012-2h14a2 2 0 012 2v6a1 1 0 01-1 1h-2" strokeLinecap="round" />
      <rect x="6" y="14" width="12" height="6" rx="1" />
    </svg>
  );
}

export default function App() {
  const [settings, setSettings] = useState<LayoutSettings>(loadSavedSettings);
  const [activePreset, setActivePreset] = useState<SizePresetKey | null>('standard');
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);

  // 手机端：非模态底部抽屉（null = 收起）
  const [activeSheet, setActiveSheet] = useState<SheetKind | null>(null);
  // 桌面端：右侧 4 标签栏
  const [desktopTab, setDesktopTab] = useState<PanelTab | 'photos'>('size');

  const [loadingDraft, setLoadingDraft] = useState(true);
  const [importing, setImporting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportResults, setExportResults] = useState<ExportPageResult[] | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [undoState, setUndoState] = useState<UndoPayload | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState<(() => void) | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);
  const orderCounterRef = useRef(1);
  const photosRef = useRef<PhotoRecord[]>([]);
  photosRef.current = photos;
  const undoRef = useRef<UndoPayload | null>(null);
  undoRef.current = undoState;

  const showToast = useCallback((msg: string, ms = 3200) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  const commitPendingUndo = useCallback((payload: UndoPayload | null) => {
    if (!payload) return;
    if (payload.wasClearAll) {
      void clearDraftPhotos();
    } else {
      for (const item of payload.items) {
        void deleteDraftPhoto(item.id);
      }
    }
    for (const item of payload.items) {
      URL.revokeObjectURL(item.thumbUrl);
    }
  }, []);

  // 注册 PWA Service Worker（prompt 模式避免 iOS 无限刷新死循环）
  useEffect(() => {
    const updateSW = registerSW({
      onNeedRefresh() {
        setUpdateAvailable(() => () => updateSW(true));
      },
      onOfflineReady() {
        showToast('已缓存到本机，断网也能使用', 2800);
      },
    });
  }, [showToast]);

  // 持久化配置
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // 忽略
    }
  }, [settings]);

  // 启动恢复 IndexedDB 草稿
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
          // 跳过损坏草稿
        }
      }
      if (!cancelled) {
        orderCounterRef.current = maxOrder + 1;
        setPhotos(restored);
        if (restored.length > 0) {
          showToast(`已恢复上次的 ${restored.length} 张照片`);
        }
        setLoadingDraft(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // 卸载清理
  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      commitPendingUndo(undoRef.current);
      for (const p of photosRef.current) URL.revokeObjectURL(p.thumbUrl);
    };
  }, [commitPendingUndo]);

  const packed = useMemo(() => packPages(photos, settings), [photos, settings]);
  const fitSuggestion = useMemo(
    () => findFitFewerPagesAdjustment(photos, settings),
    [photos, settings]
  );

  // 确保当前页索引合法
  useEffect(() => {
    if (packed.pages.length === 0) {
      setCurrentPageIdx(0);
    } else if (currentPageIdx >= packed.pages.length) {
      setCurrentPageIdx(packed.pages.length - 1);
    }
  }, [packed.pages.length, currentPageIdx]);

  const activePage = packed.pages[currentPageIdx] ?? packed.pages[0] ?? null;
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

  const handleApplyFitSuggestion = useCallback(() => {
    if (!fitSuggestion) return;
    setActivePreset(null);
    setSettings((prev) => ({
      ...prev,
      landscapeWidthMm: fitSuggestion.landscapeWidthMm,
      portraitHeightMm: fitSuggestion.portraitHeightMm,
      squareSizeMm: fitSuggestion.squareSizeMm,
    }));
    setCurrentPageIdx(Math.max(0, fitSuggestion.targetPages - 1));
    showToast(`已微缩尺寸，正好排入 ${fitSuggestion.targetPages} 页 A4`);
  }, [fitSuggestion, showToast]);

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
          persistPhotoRecord(rec);
          added++;
        } catch {
          failed++;
        }
      }

      setImporting(false);
      if (batch.length > 0) {
        setPhotos((prev) => [...prev, ...batch]);
      }

      if (failed > 0) {
        showToast(
          `已导入 ${added} 张，${failed} 张未能读取（HEIC 请用 Safari 打开）`,
          4500
        );
      } else {
        showToast(`已添加 ${added} 张照片`);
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

        ctx.fillStyle = 'rgba(255,255,255,0.32)';
        ctx.beginPath();
        ctx.arc(w * 0.28, h * 0.34, Math.min(w, h) * 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(44,39,33,0.72)';
        ctx.font = `bold ${Math.round(Math.min(w, h) * 0.085)}px sans-serif`;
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
        persistPhotoRecord(rec);
      }
    }
    canvas.width = 1;
    canvas.height = 1;

    setImporting(false);
    setPhotos((prev) => [...prev, ...batch]);
    showToast('已加载 28 张示例照片');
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
          persistPhotoRecord(updated);
          return updated;
        })
      );
    },
    []
  );

  const scheduleUndo = useCallback(
    (payload: UndoPayload) => {
      // 若之前还有待提交的撤销，先立刻清理释放内存
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      commitPendingUndo(undoRef.current);

      setUndoState(payload);
      undoTimerRef.current = window.setTimeout(() => {
        commitPendingUndo(undoRef.current);
        setUndoState(null);
      }, 5000);
    },
    [commitPendingUndo]
  );

  const handleUndo = useCallback(() => {
    const payload = undoRef.current;
    if (!payload) return;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setPhotos((prev) => {
      const merged = [...prev, ...payload.items];
      merged.sort((a, b) => a.order - b.order);
      return merged;
    });
    if (payload.prevSelectedId) setSelectedId(payload.prevSelectedId);
    setUndoState(null);
    showToast('已撤销删除');
  }, [showToast]);

  const handleDeletePhoto = useCallback(
    (id: string) => {
      const target = photosRef.current.find((p) => p.id === id);
      if (!target) return;
      const prevSelectedId = selectedId;
      setPhotos((prev) => prev.filter((p) => p.id !== id));
      if (selectedId === id) {
        setSelectedId(null);
        setActiveSheet((cur) => (cur === 'photo-edit' ? null : cur));
      }
      scheduleUndo({
        message: '已删除 1 张照片',
        items: [target],
        wasClearAll: false,
        prevSelectedId,
      });
    },
    [scheduleUndo, selectedId]
  );

  const handleClearAll = useCallback(() => {
    if (photosRef.current.length === 0) return;
    const all = [...photosRef.current];
    const prevSelectedId = selectedId;
    setPhotos([]);
    setSelectedId(null);
    setActiveSheet(null);
    setCurrentPageIdx(0);
    scheduleUndo({
      message: `已清空 ${all.length} 张照片`,
      items: all,
      wasClearAll: true,
      prevSelectedId,
    });
  }, [scheduleUndo, selectedId]);

  const handleSelectPhoto = useCallback(
    (id: string) => {
      setSelectedId(id);
      // 自动切换到包含该照片的页码
      const pageIdx = packed.pages.findIndex((pg) => pg.items.some((it) => it.photo.id === id));
      if (pageIdx >= 0) setCurrentPageIdx(pageIdx);
      setActiveSheet('photo-edit');
      setDesktopTab('photos');
    },
    [packed.pages]
  );

  const handleExport = useCallback(async () => {
    if (packed.pages.length === 0) return;
    try {
      const results = await generateExportPages(packed, settings, (p) => {
        setExportProgress(p);
      });
      setExportResults(results);
    } catch (err) {
      showToast(`生成失败：${err instanceof Error ? err.message : '请重试'}`, 4500);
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

  const toggleMobileSheet = (kind: SheetKind) => {
    setActiveSheet((cur) => (cur === kind ? null : kind));
  };

  // 桌面端全局拖拽导入
  useEffect(() => {
    const onEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current++;
      setDragActive(true);
    };
    const onOver = (e: DragEvent) => e.preventDefault();
    const onLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current--;
      if (dragDepthRef.current <= 0) {
        dragDepthRef.current = 0;
        setDragActive(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragActive(false);
      if (e.dataTransfer?.files?.length) {
        void handleImportFiles(e.dataTransfer.files);
      }
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleImportFiles]);

  const sheetTitle =
    activeSheet === 'photos'
      ? `照片清单（${photos.length} 张）`
      : activeSheet === 'size'
        ? '照片尺寸'
        : activeSheet === 'style'
          ? '版式与裁剪'
          : activeSheet === 'print'
            ? '打印与画质'
            : '单张微调';

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#f3f0ea] lg:flex-row">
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

      {/* 左侧主区域（手机为整屏垂直工作台） */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* 极简顶栏 */}
        <header className="pt-safe shrink-0 border-b border-[#e5dfd5] bg-white/95 backdrop-blur">
          <div className="flex h-12 items-center justify-between gap-2 px-3.5 lg:h-14 lg:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-[15.5px] font-bold text-[#2c2721] lg:text-[17px]">
                手帐照片排版
              </h1>
              {photos.length > 0 && (
                <span className="shrink-0 rounded-full bg-[#faf8f5] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#766d62] ring-1 ring-[#e5dfd5] tabular-nums">
                  {packed.totalStickers} 张 · {packed.pages.length} 页
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHelp(true)}
                aria-label="使用说明"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e5dfd5] bg-[#faf8f5] text-[14px] font-bold text-[#766d62]"
              >
                ?
              </button>
              <button
                type="button"
                onClick={() => void handleExport()}
                disabled={photos.length === 0 || !!exportProgress}
                className="min-h-[36px] rounded-full bg-[#b85d3b] px-4 text-[13px] font-semibold text-white transition disabled:opacity-40"
              >
                导出
              </button>
            </div>
          </div>
        </header>

        {/* 常驻主舞台（A4 预览永远可见，打开底部抽屉也不会盲调） */}
        <main
          className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
          onClick={() => {
            if (activeSheet === 'photo-edit') setActiveSheet(null);
          }}
        >
          {loadingDraft ? (
            <div className="m-auto text-[13px] text-[#766d62]">正在恢复本地草稿…</div>
          ) : photos.length === 0 ? (
            <div className="flex flex-1 items-center justify-center overflow-y-auto p-4">
              <div className="w-full max-w-[420px] rounded-2xl border border-[#e5dfd5] bg-white px-6 py-8 text-center shadow-[0_6px_24px_rgba(44,39,33,0.06)]">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#fcf1ec] text-[#b85d3b]">
                  <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <rect x="3" y="4" width="18" height="16" rx="2.5" />
                    <circle cx="9" cy="9.5" r="1.5" />
                    <path d="M21 15l-4.5-4.5L9 18" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <h2 className="text-[19px] font-bold text-[#2c2721]">
                  把手机照片，正好排满一张 A4 贴纸
                </h2>
                <p className="mt-2 text-[13px] leading-relaxed text-[#766d62]">
                  自动适配手帐格子留白写字，导出高清图片无页脚、不裁剪。
                </p>

                <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#f4f9f5] px-3 py-1 text-[11.5px] font-medium text-[#2f6f4e] ring-1 ring-[#d7ebdd]">
                  <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor">
                    <path
                      fillRule="evenodd"
                      d="M10 2a4 4 0 00-4 4v2H5a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 002-2v-6a2 2 0 00-2-2h-1V6a4 4 0 00-4-4zm-2 6V6a2 2 0 114 0v2H8z"
                      clipRule="evenodd"
                    />
                  </svg>
                  纯本地离线处理 · 照片绝不上传
                </div>

                <div className="mt-6 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={triggerPickFiles}
                    disabled={importing}
                    className="min-h-[48px] w-full rounded-xl bg-[#b85d3b] text-[15px] font-semibold text-white shadow-sm"
                  >
                    {importing ? '正在读取照片…' : '从相册选择照片'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleGenerateDemo()}
                    disabled={importing}
                    className="min-h-[42px] w-full rounded-xl text-[13.5px] font-medium text-[#766d62] hover:bg-[#faf8f5]"
                  >
                    加载示例看看效果
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* 画布上方紧凑工具条（翻页 / 缩放 / 一键塞满页提示） */}
              <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 px-3 pt-2.5 pb-1">
                {packed.pages.length > 1 && (
                  <div className="flex items-center gap-1 rounded-full bg-white p-0.5 shadow-sm ring-1 ring-[#e5dfd5]">
                    {packed.pages.map((pg, idx) => (
                      <button
                        key={pg.pageNum}
                        type="button"
                        onClick={() => setCurrentPageIdx(idx)}
                        className={`min-h-[28px] rounded-full px-2.5 text-[11.5px] font-semibold tabular-nums transition ${
                          idx === currentPageIdx
                            ? 'bg-[#2c2721] text-white'
                            : 'text-[#766d62]'
                        }`}
                      >
                        第 {pg.pageNum} 页
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  className="min-h-[30px] rounded-full bg-white px-3 text-[11.5px] font-semibold text-[#4f4840] shadow-sm ring-1 ring-[#e5dfd5]"
                >
                  {zoomed ? '适应整页' : '放大查看'}
                </button>

                {fitSuggestion && (
                  <button
                    type="button"
                    onClick={handleApplyFitSuggestion}
                    className="min-h-[30px] rounded-full bg-[#fcf1ec] px-3 text-[11.5px] font-semibold text-[#b85d3b] shadow-sm ring-1 ring-[#e9c4b5]"
                  >
                    末页仅 {fitSuggestion.overflowCount} 张 · 点此微缩塞进 {fitSuggestion.targetPages} 页
                  </button>
                )}

                {packed.lowResCount > 0 && (
                  <span className="rounded-full bg-[#fff3e6] px-2.5 py-1 text-[11px] font-semibold text-[#b54708]">
                    {packed.lowResCount} 张偏糊
                  </span>
                )}
              </div>

              {/* A4 画布容器 */}
              <div
                className={`flex min-h-0 flex-1 items-center justify-center px-3 py-2 lg:px-6 lg:py-4 ${
                  zoomed ? 'overflow-auto items-start justify-start' : 'overflow-hidden'
                }`}
              >
                {activePage && (
                  <PagePreview
                    page={activePage}
                    settings={settings}
                    marginMm={packed.marginMm}
                    selectedId={selectedId}
                    zoomed={zoomed}
                    onSelect={handleSelectPhoto}
                  />
                )}
              </div>

              {/* 画布下方横向缩略图条（拇指精准点选，抽屉收起时展示） */}
              {(!activeSheet || typeof window === 'undefined') && (
                <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-3 pb-2.5 pt-1 lg:px-5 lg:pb-3">
                  <button
                    type="button"
                    onClick={triggerPickFiles}
                    disabled={importing}
                    aria-label="添加更多照片"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#c8bdb0] bg-white text-xl font-light text-[#766d62]"
                  >
                    +
                  </button>
                  {photos.map((p, idx) => {
                    const isSel = p.id === selectedId;
                    const pageHasLow = packed.pages.some((pg) =>
                      pg.items.some((it) => it.photo.id === p.id && it.lowResWarning)
                    );
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectPhoto(p.id)}
                        className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white transition ${
                          isSel
                            ? 'ring-2 ring-[#b85d3b] ring-offset-1 ring-offset-[#f3f0ea]'
                            : 'ring-1 ring-[#e2dbd0]'
                        }`}
                      >
                        <img
                          src={p.thumbUrl}
                          alt={p.name}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute right-0 bottom-0 rounded-tl-md bg-black/55 px-1 text-[9px] leading-tight font-medium text-white tabular-nums">
                          {idx + 1}
                        </span>
                        {pageHasLow && (
                          <span className="absolute top-1 left-1 h-2 w-2 rounded-full bg-[#e07a16] ring-1 ring-white" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </main>

        {/* 手机端：非模态底部抽屉（画布依然露在上面实时联动） */}
        {activeSheet && (
          <div className="sheet-enter flex max-h-[46dvh] shrink-0 flex-col rounded-t-2xl border-t border-[#e5dfd5] bg-white shadow-[0_-8px_28px_rgba(44,39,33,0.1)] lg:hidden">
            <div className="flex shrink-0 items-center justify-between px-4 pt-2 pb-2">
              <div className="w-10" />
              <div className="flex flex-col items-center gap-1">
                <span className="h-1 w-9 rounded-full bg-[#ded6ca]" />
                <span className="text-[13px] font-bold text-[#2c2721]">{sheetTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                className="min-h-[32px] w-10 text-right text-[13px] font-semibold text-[#b85d3b]"
              >
                完成
              </button>
            </div>

            <div className="overscroll-contain flex-1 overflow-y-auto px-4 pb-4">
              {activeSheet === 'photo-edit' && selectedPhoto ? (
                <JournalMockup
                  photo={selectedPhoto}
                  settings={settings}
                  onUpdate={handleUpdatePhoto}
                  onDelete={handleDeletePhoto}
                />
              ) : activeSheet === 'photos' ? (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={triggerPickFiles}
                      disabled={importing}
                      className="min-h-[44px] flex-1 rounded-xl bg-[#b85d3b] text-[13.5px] font-semibold text-white"
                    >
                      {importing ? '读取中…' : '+ 添加照片'}
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAll}
                      disabled={photos.length === 0}
                      className="min-h-[44px] rounded-xl border border-[#e5dfd5] bg-[#faf8f5] px-4 text-[13px] font-semibold text-[#766d62] disabled:opacity-40"
                    >
                      清空
                    </button>
                  </div>

                  {photos.length === 0 ? (
                    <p className="py-6 text-center text-[13px] text-[#766d62]">还没有照片</p>
                  ) : (
                    <div className="grid grid-cols-4 gap-2">
                      {photos.map((p, idx) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleSelectPhoto(p.id)}
                          className={`relative aspect-square overflow-hidden rounded-xl bg-[#faf8f5] ${
                            p.id === selectedId ? 'ring-2 ring-[#b85d3b]' : 'ring-1 ring-[#e5dfd5]'
                          }`}
                        >
                          <img src={p.thumbUrl} alt={p.name} className="h-full w-full object-cover" />
                          <span className="absolute right-1 bottom-1 rounded bg-black/55 px-1 text-[10px] text-white tabular-nums">
                            {idx + 1}
                          </span>
                          {p.copies > 1 && (
                            <span className="absolute top-1 left-1 rounded bg-[#b85d3b] px-1 text-[9.5px] font-bold text-white">
                              ×{p.copies}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <SettingsPanel
                  section={activeSheet === 'photo-edit' ? 'size' : activeSheet}
                  settings={settings}
                  activePreset={activePreset}
                  onChange={handleSettingsChange}
                  onSelectPreset={handleSelectPreset}
                />
              )}
            </div>
          </div>
        )}

        {/* 手机端：底部 4 类导航栏（热区 ≥ 48px） */}
        <nav className="pb-safe shrink-0 border-t border-[#e5dfd5] bg-white lg:hidden">
          <div className="grid grid-cols-4">
            {(
              [
                ['photos', '照片'],
                ['size', '尺寸'],
                ['style', '版式'],
                ['print', '打印'],
              ] as [SheetKind, string][]
            ).map(([kind, label]) => {
              const active = activeSheet === kind || (kind === 'photos' && activeSheet === 'photo-edit');
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => toggleMobileSheet(kind)}
                  className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                    active ? 'text-[#b85d3b]' : 'text-[#766d62]'
                  }`}
                >
                  <TabIcon kind={kind as 'photos' | 'size' | 'style' | 'print'} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* 桌面端：右侧紧凑 4 标签面板 */}
      <aside className="hidden w-[364px] shrink-0 flex-col border-l border-[#e5dfd5] bg-white lg:flex">
        <div className="grid shrink-0 grid-cols-4 border-b border-[#e5dfd5] bg-[#faf8f5]">
          {(
            [
              ['photos', '照片'],
              ['size', '尺寸'],
              ['style', '版式'],
              ['print', '打印'],
            ] as [PanelTab | 'photos', string][]
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setDesktopTab(tab)}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 border-b-2 text-[11.5px] font-semibold transition ${
                desktopTab === tab
                  ? 'border-[#b85d3b] bg-white text-[#b85d3b]'
                  : 'border-transparent text-[#766d62] hover:text-[#2c2721]'
              }`}
            >
              <TabIcon kind={tab} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {desktopTab === 'photos' ? (
            <div className="space-y-4">
              {selectedPhoto && (
                <div className="rounded-xl border border-[#e5dfd5] bg-white p-3">
                  <JournalMockup
                    photo={selectedPhoto}
                    settings={settings}
                    onUpdate={handleUpdatePhoto}
                    onDelete={handleDeletePhoto}
                  />
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={triggerPickFiles}
                  disabled={importing}
                  className="min-h-[40px] flex-1 rounded-xl bg-[#b85d3b] text-[13px] font-semibold text-white"
                >
                  {importing ? '读取中…' : '+ 添加照片'}
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  disabled={photos.length === 0}
                  className="min-h-[40px] rounded-xl border border-[#e5dfd5] bg-[#faf8f5] px-3.5 text-[13px] font-semibold text-[#766d62] disabled:opacity-40"
                >
                  清空
                </button>
              </div>

              {photos.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-[#766d62]">
                  把照片拖进窗口，或点击上方添加
                </p>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {photos.map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectPhoto(p.id)}
                      className={`relative aspect-square overflow-hidden rounded-lg bg-[#faf8f5] ${
                        p.id === selectedId ? 'ring-2 ring-[#b85d3b]' : 'ring-1 ring-[#e5dfd5]'
                      }`}
                    >
                      <img src={p.thumbUrl} alt={p.name} className="h-full w-full object-cover" />
                      <span className="absolute right-1 bottom-1 rounded bg-black/55 px-1 text-[9.5px] text-white tabular-nums">
                        {idx + 1}
                      </span>
                      {p.copies > 1 && (
                        <span className="absolute top-1 left-1 rounded bg-[#b85d3b] px-1 text-[9px] font-bold text-white">
                          ×{p.copies}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <SettingsPanel
              section={desktopTab}
              settings={settings}
              activePreset={activePreset}
              onChange={handleSettingsChange}
              onSelectPreset={handleSelectPreset}
            />
          )}
        </div>
      </aside>

      {/* 桌面端拖拽蒙层 */}
      {dragActive && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center border-4 border-dashed border-[#b85d3b] bg-[#b85d3b]/15">
          <div className="rounded-2xl bg-white px-7 py-5 text-[16px] font-bold text-[#b85d3b] shadow-xl">
            松开即可导入照片
          </div>
        </div>
      )}

      {/* 导出进度弹窗（带可视化进度条） */}
      {exportProgress && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-[340px] rounded-2xl bg-white p-5 text-center shadow-2xl">
            <div className="text-[15px] font-bold text-[#2c2721]">正在生成高清 A4 图片</div>
            <p className="mt-1.5 text-[12.5px] text-[#766d62]">{exportProgress.message}</p>
            <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#efeae2]">
              <div
                className="h-full rounded-full bg-[#b85d3b] transition-all duration-150"
                style={{ width: `${Math.max(4, exportProgress.percent)}%` }}
              />
            </div>
            <p className="mt-2.5 text-[11px] text-[#968b7c]">本地处理中，请保持屏幕常亮</p>
          </div>
        </div>
      )}

      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}

      {exportResults && (
        <ExportModal
          pages={exportResults}
          printerMode={settings.printerMode}
          onClose={handleCloseExport}
        />
      )}

      {/* PWA 新版本更新提示 */}
      {updateAvailable && (
        <div className="fixed top-14 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#2c2721] px-4 py-2 text-[12.5px] text-white shadow-lg">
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

      {/* 撤销删除提示条 */}
      {undoState && (
        <div className="fixed bottom-16 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#2c2721] px-4 py-2.5 text-[13px] text-white shadow-xl lg:bottom-6">
          <span>{undoState.message}</span>
          <button
            type="button"
            onClick={handleUndo}
            className="rounded-full bg-[#b85d3b] px-3 py-1 text-[12px] font-semibold text-white"
          >
            撤销
          </button>
        </div>
      )}

      {/* 轻量消息提示 */}
      {toast && !undoState && (
        <div className="pointer-events-none fixed bottom-16 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-full bg-[#2c2721]/92 px-4 py-2 text-center text-[12.5px] text-white shadow-lg lg:bottom-6">
          {toast}
        </div>
      )}
    </div>
  );
}
