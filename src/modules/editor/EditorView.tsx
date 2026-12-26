import React, { useEffect, useRef, useState } from 'react';
import {
  Stage,
  Layer,
  Text as KonvaText,
  Rect as KonvaRect,
  Image as KonvaImage,
  Group,
  Transformer,
} from 'react-konva';
import type Konva from 'konva';
import {
  Type,
  Square,
  Upload,
  Undo2,
  Redo2,
  Download,
  Printer,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
  Save,
  Maximize2,
  Grid,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import type {
  EditorLayer,
  RectEditorLayer,
  TextEditorLayer,
} from '../../types/studio';
import { uid } from '../../lib/units';
import {
  base64ToBlob,
  loadImageFromBlob,
  sanitizeFilename,
  triggerBlobDownload,
} from '../../lib/imageUtils';
import { exportImageToExactPdf } from '../../lib/pdfExport';

const ARABIC_FONTS = [
  'Cairo',
  'IBM Plex Sans Arabic',
  'Tajawal',
  'Noto Kufi Arabic',
  'Amiri',
  'Arial',
];

const CANVAS_PRESETS = [
  { label: 'مربع 1080×1080', w: 1080, h: 1080 },
  { label: 'عمودي 1080×1350', w: 1080, h: 1350 },
  { label: 'أفقي 1600×900', w: 1600, h: 900 },
  { label: 'A4 مبسط 1240×1754', w: 1240, h: 1754 },
  { label: 'بطاقة 1050×640', w: 1050, h: 640 },
];

export const EditorView: React.FC = () => {
  const activeProject = useStudioStore((s) => s.activeProject);
  const activeAssets = useStudioStore((s) => s.activeAssets);
  const activeAssetId = useStudioStore((s) => s.activeAssetId);
  const createNewProject = useStudioStore((s) => s.createNewProject);
  const openImageFileIntoProject = useStudioStore((s) => s.openImageFileIntoProject);
  const saveBlobAsRevision = useStudioStore((s) => s.saveBlobAsRevision);
  const persistActiveProject = useStudioStore((s) => s.persistActiveProject);
  const setModule = useStudioStore((s) => s.setModule);
  const pushToast = useStudioStore((s) => s.pushToast);

  const stageRef = useRef<Konva.Stage | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const nodeRefs = useRef<Record<string, Konva.Node | null>>({});
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const [hostWidth, setHostWidth] = useState(560);

  useEffect(() => {
    const el = canvasHostRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.max(240, el.clientWidth - 36);
      setHostWidth(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const [canvasW, setCanvasW] = useState(activeProject?.editor.canvasWidth ?? 1080);
  const [canvasH, setCanvasH] = useState(activeProject?.editor.canvasHeight ?? 1080);
  const [bgColor, setBgColor] = useState(activeProject?.editor.backgroundColor ?? '#ffffff');
  const [showGuides, setShowGuides] = useState(activeProject?.editor.showGuides ?? true);
  const [bleedMm, setBleedMm] = useState(activeProject?.editor.bleedMm ?? 3);
  const [safeMarginMm, setSafeMarginMm] = useState(activeProject?.editor.safeMarginMm ?? 5);

  const [layers, setLayers] = useState<EditorLayer[]>(activeProject?.editor.layers ?? []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<EditorLayer[][]>([]);
  const [redoStack, setRedoStack] = useState<EditorLayer[][]>([]);
  const [loadedImages, setLoadedImages] = useState<Record<string, HTMLImageElement>>({});
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [backgroundAssetId, setBackgroundAssetId] = useState<string | null>(
    activeProject?.editor.backgroundAssetId ?? activeAssetId
  );

  // Sync when switching project
  const lastProjectIdRef = useRef<string | null>(activeProject?.id ?? null);
  useEffect(() => {
    if (activeProject && activeProject.id !== lastProjectIdRef.current) {
      lastProjectIdRef.current = activeProject.id;
      setCanvasW(activeProject.editor.canvasWidth);
      setCanvasH(activeProject.editor.canvasHeight);
      setBgColor(activeProject.editor.backgroundColor);
      setShowGuides(activeProject.editor.showGuides);
      setBleedMm(activeProject.editor.bleedMm);
      setSafeMarginMm(activeProject.editor.safeMarginMm);
      setLayers(activeProject.editor.layers);
      setBackgroundAssetId(activeProject.editor.backgroundAssetId ?? activeProject.activeAssetId);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedId(null);
    }
  }, [activeProject]);

  // Load background image blob
  useEffect(() => {
    let active = true;
    const targetId = backgroundAssetId ?? activeAssetId;
    const asset = activeAssets.find((a) => a.id === targetId);
    if (!asset) {
      setBgImage(null);
      return;
    }
    void loadImageFromBlob(asset.blob)
      .then((img) => {
        if (active) setBgImage(img);
      })
      .catch(() => {
        if (active) setBgImage(null);
      });
    return () => {
      active = false;
    };
  }, [backgroundAssetId, activeAssetId, activeAssets]);

  // Load image layer assets
  useEffect(() => {
    let active = true;
    const imageLayers = layers.filter((l) => l.type === 'image');
    for (const l of imageLayers) {
      if (l.type !== 'image' || loadedImages[l.assetId]) continue;
      const asset = activeAssets.find((a) => a.id === l.assetId);
      if (!asset) continue;
      void loadImageFromBlob(asset.blob)
        .then((img) => {
          if (active) {
            setLoadedImages((prev) => ({ ...prev, [l.assetId]: img }));
          }
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [layers, activeAssets, loadedImages]);

  // Attach Transformer to selected unlocked node
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    const layer = layers.find((l) => l.id === selectedId);
    const node = selectedId ? nodeRefs.current[selectedId] : null;
    if (node && layer && !layer.locked && layer.visible) {
      tr.nodes([node]);
    } else {
      tr.nodes([]);
    }
    tr.getLayer()?.batchDraw();
  }, [selectedId, layers]);

  // Debounced autosave
  const saveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!activeProject) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void persistActiveProject((prev) => ({
        ...prev,
        editor: {
          ...prev.editor,
          canvasWidth: canvasW,
          canvasHeight: canvasH,
          backgroundColor: bgColor,
          showGuides,
          bleedMm,
          safeMarginMm,
          backgroundAssetId,
          layers,
        },
      }));
    }, 800);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers, canvasW, canvasH, bgColor, showGuides, bleedMm, safeMarginMm, backgroundAssetId]);

  const commitLayers = (next: EditorLayer[]) => {
    setUndoStack((prev) => [...prev.slice(-30), layers]);
    setRedoStack([]);
    setLayers(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, layers]);
    setLayers(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, layers]);
    setLayers(next);
  };

  const ensureProject = async () => {
    if (!activeProject) {
      await createNewProject('تصميم جديد');
    }
  };

  const addArabicTextLayer = async (presetText = 'عرض خاص 50% - أهلاً وسهلاً') => {
    await ensureProject();
    const newLayer: TextEditorLayer = {
      id: uid('txt'),
      type: 'text',
      name: presetText.slice(0, 18),
      text: presetText,
      x: Math.round(canvasW * 0.1),
      y: Math.round(canvasH * 0.4),
      width: Math.round(canvasW * 0.8),
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      scaleX: 1,
      scaleY: 1,
      fontFamily: 'Cairo',
      fontSize: Math.max(36, Math.round(canvasW * 0.065)),
      fontWeight: 'bold',
      fill: '#0f172a',
      align: 'center',
      direction: 'rtl',
      lineHeight: 1.35,
      letterSpacing: 0,
      stroke: '#ffffff',
      strokeWidth: 0,
      shadowEnabled: false,
      shadowColor: '#000000',
      shadowBlur: 10,
      shadowOffsetX: 3,
      shadowOffsetY: 3,
      backgroundEnabled: false,
      backgroundColor: '#fef08a',
      backgroundPadding: 14,
      backgroundRadius: 12,
    };
    commitLayers([...layers, newLayer]);
    setSelectedId(newLayer.id);
  };

  const addShapeLayer = async () => {
    await ensureProject();
    const newLayer: RectEditorLayer = {
      id: uid('rect'),
      type: 'rect',
      name: 'مستطيل زخرفي',
      x: Math.round(canvasW * 0.25),
      y: Math.round(canvasH * 0.25),
      width: Math.round(canvasW * 0.5),
      height: Math.round(canvasH * 0.16),
      rotation: 0,
      opacity: 0.9,
      visible: true,
      locked: false,
      scaleX: 1,
      scaleY: 1,
      fill: '#0d9488',
      stroke: '#0f172a',
      strokeWidth: 0,
      cornerRadius: 18,
    };
    commitLayers([...layers, newLayer]);
    setSelectedId(newLayer.id);
  };

  const handleOpenBackground = async (file: File) => {
    const asset = await openImageFileIntoProject(file, { targetModule: 'editor' });
    if (asset) {
      setBackgroundAssetId(asset.id);
      // Fit canvas ratio cleanly keeping max side <= 1600 for smooth editing
      const maxSide = 1400;
      const scale = Math.min(1, maxSide / Math.max(asset.width, asset.height));
      setCanvasW(Math.max(200, Math.round(asset.width * scale)));
      setCanvasH(Math.max(200, Math.round(asset.height * scale)));
    }
  };

  const handleAddOverlayImage = async (file: File) => {
    const asset = await openImageFileIntoProject(file, { targetModule: 'editor' });
    if (!asset) return;
    const maxW = canvasW * 0.4;
    const ratio = asset.height / Math.max(1, asset.width);
    const w = Math.min(asset.width, maxW);
    const h = w * ratio;
    const imgLayer: EditorLayer = {
      id: uid('img'),
      type: 'image',
      name: asset.name.slice(0, 18),
      assetId: asset.id,
      x: Math.round((canvasW - w) / 2),
      y: Math.round((canvasH - h) / 2),
      width: Math.round(w),
      height: Math.round(h),
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      scaleX: 1,
      scaleY: 1,
    };
    commitLayers([...layers, imgLayer]);
    setSelectedId(imgLayer.id);
  };

  const updateLayer = (id: string, patch: Partial<EditorLayer>) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? ({ ...l, ...patch } as EditorLayer) : l)));
  };

  const duplicateLayer = (id: string) => {
    const src = layers.find((l) => l.id === id);
    if (!src) return;
    const copy: EditorLayer = {
      ...structuredClone(src),
      id: uid(src.type),
      name: `${src.name} (نسخة)`,
      x: src.x + 24,
      y: src.y + 24,
    };
    commitLayers([...layers, copy]);
    setSelectedId(copy.id);
  };

  const deleteLayer = (id: string) => {
    commitLayers(layers.filter((l) => l.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const moveLayer = (id: string, direction: 'up' | 'down') => {
    const idx = layers.findIndex((l) => l.id === id);
    if (idx < 0) return;
    const target = direction === 'up' ? idx + 1 : idx - 1;
    if (target < 0 || target >= layers.length) return;
    const next = [...layers];
    [next[idx], next[target]] = [next[target], next[idx]];
    commitLayers(next);
  };

  const exportStageBlob = async (format: 'png' | 'jpg'): Promise<Blob> => {
    const stage = stageRef.current;
    if (!stage) throw new Error('لوحة الرسم غير جاهزة.');
    // Temporarily hide selection & guides during export
    const tr = transformerRef.current;
    const prevShowGuides = showGuides;
    tr?.nodes([]);
    setShowGuides(false);
    await new Promise((r) => setTimeout(r, 40));
    stage.draw();
    const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
    const dataUrl = stage.toDataURL({
      mimeType,
      quality: 0.94,
      pixelRatio: 1,
    });
    setShowGuides(prevShowGuides);
    if (selectedId && nodeRefs.current[selectedId]) {
      tr?.nodes([nodeRefs.current[selectedId]!]);
    }
    return base64ToBlob(dataUrl, mimeType);
  };

  const handleExport = async (format: 'png' | 'jpg' | 'pdf') => {
    try {
      const name = sanitizeFilename(activeProject?.name ?? 'design');
      if (format === 'pdf') {
        const pngBlob = await exportStageBlob('png');
        const printW = activeProject?.printSettings.widthMm ?? 210;
        const printH = Math.round((canvasH / canvasW) * printW);
        const pdfRes = await exportImageToExactPdf({
          blob: pngBlob,
          widthMm: printW,
          heightMm: printH,
          bleedMm,
          title: name,
        });
        triggerBlobDownload(pdfRes.blob, `${name}.pdf`);
        pushToast({ type: 'success', title: 'تم تصدير التصميم بصيغة PDF' });
      } else {
        const blob = await exportStageBlob(format);
        triggerBlobDownload(blob, `${name}.${format}`);
        pushToast({ type: 'success', title: `تم تصدير التصميم بصيغة ${format.toUpperCase()}` });
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'تعذّر تصدير التصميم',
        description: err instanceof Error ? err.message : 'حاول مرة أخرى.',
      });
    }
  };

  const handleFlattenSave = async (navigateTo?: 'print' | 'upscaling') => {
    try {
      const blob = await exportStageBlob('png');
      await saveBlobAsRevision({
        blob,
        name: `${sanitizeFilename(activeProject?.name ?? 'design')}_edited.png`,
        origin: 'edited',
        isOriginal: false,
        module: 'editor',
        actionLabel: 'حفظ نسخة مدمجة من المحرر (مع إبقاء الطبقات قابلة للتعديل)',
        width: canvasW,
        height: canvasH,
      });
      pushToast({ type: 'success', title: 'تم حفظ نسخة التصميم الجديدة بنجاح' });
      if (navigateTo) setModule(navigateTo);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'تعذّر الحفظ',
        description: err instanceof Error ? err.message : 'حدث خطأ غير متوقع.',
      });
    }
  };

  const selectedLayer = layers.find((l) => l.id === selectedId) ?? null;

  // Responsive preview scaling so canvas never clips horizontally in RTL panels
  const previewMaxW = Math.min(680, hostWidth);
  const previewMaxH = 560;
  const previewScale = Math.min(
    1,
    previewMaxW / Math.max(1, canvasW),
    previewMaxH / Math.max(1, canvasH)
  );
  const pxPerMm = canvasW / Math.max(1, activeProject?.printSettings.widthMm ?? 210);
  const safePx = safeMarginMm * pxPerMm;
  const bleedPx = bleedMm * pxPerMm;

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-5 space-y-4">
      {/* Top toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800">
            <Upload className="w-3.5 h-3.5 text-teal-700" />
            <span>خلفية</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleOpenBackground(f);
                e.target.value = '';
              }}
            />
          </label>
          <button
            onClick={() => void addArabicTextLayer()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white px-3.5 py-2 text-xs font-bold"
          >
            <Type className="w-3.5 h-3.5" />
            <span>إضافة نص عربي</span>
          </button>
          <button
            onClick={() => void addShapeLayer()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
          >
            <Square className="w-3.5 h-3.5" />
            <span>شكل</span>
          </button>
          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800">
            <Upload className="w-3.5 h-3.5" />
            <span>شعار/صورة</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleAddOverlayImage(f);
                e.target.value = '';
              }}
            />
          </label>
          <div className="h-6 w-px bg-slate-200 mx-1 hidden sm:block" />
          <button
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="تراجع"
            title="تراجع"
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-35"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="إعادة"
            title="إعادة"
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-35"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowGuides((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-bold ${
              showGuides ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>الهوامش والنزف</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => void handleFlattenSave()}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 px-3 py-2 text-xs font-bold"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ نسخة</span>
          </button>
          <button
            onClick={() => void handleFlattenSave('upscaling')}
            className="inline-flex items-center gap-1 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 px-3 py-2 text-xs font-bold"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>تكبير</span>
          </button>
          <button
            onClick={() => void handleFlattenSave('print')}
            className="inline-flex items-center gap-1 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 px-3 py-2 text-xs font-bold"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>للطباعة</span>
          </button>
          <button
            onClick={() => void handleExport('png')}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3 py-2 text-xs font-bold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
          <button
            onClick={() => void handleExport('jpg')}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
          >
            <span>JPG</span>
          </button>
          <button
            onClick={() => void handleExport('pdf')}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-3 py-2 text-xs font-bold"
          >
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Main 3-column workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Right panel: Layers */}
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">الطبقات ({layers.length})</h2>
            <select
              value={`${canvasW}x${canvasH}`}
              onChange={(e) => {
                const [w, h] = e.target.value.split('x').map(Number);
                if (w && h) {
                  setCanvasW(w);
                  setCanvasH(h);
                }
              }}
              aria-label="مقاس لوحة العمل"
              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold"
            >
              {CANVAS_PRESETS.map((p) => (
                <option key={p.label} value={`${p.w}x${p.h}`}>
                  {p.label}
                </option>
              ))}
              {!CANVAS_PRESETS.some((p) => p.w === canvasW && p.h === canvasH) && (
                <option value={`${canvasW}x${canvasH}`}>
                  {canvasW}×{canvasH}
                </option>
              )}
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600">لون الخلفية:</span>
            <input
              type="color"
              value={bgColor}
              onChange={(e) => setBgColor(e.target.value)}
              className="w-7 h-7 rounded border border-slate-200 cursor-pointer"
            />
            {bgImage && (
              <button
                onClick={() => {
                  setBackgroundAssetId(null);
                  setBgImage(null);
                }}
                className="text-[11px] text-red-600 hover:underline mr-auto"
              >
                إزالة صورة الخلفية
              </button>
            )}
          </div>

          {layers.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
              اضغط &quot;إضافة نص عربي&quot; أو &quot;شكل&quot; أو &quot;شعار/صورة&quot; لبدء التصميم.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[380px] overflow-y-auto">
              {[...layers].reverse().map((l) => {
                const isSel = l.id === selectedId;
                return (
                  <div
                    key={l.id}
                    onClick={() => setSelectedId(l.id)}
                    className={`rounded-xl border px-2.5 py-2 flex items-center gap-1.5 cursor-pointer transition ${
                      isSel
                        ? 'border-indigo-500 bg-indigo-50'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <span className="text-[10px] font-bold rounded bg-white px-1.5 py-0.5 border border-slate-200 text-slate-600">
                      {l.type === 'text' ? 'نص' : l.type === 'image' ? 'صورة' : 'شكل'}
                    </span>
                    <span className="text-xs font-semibold text-slate-900 truncate flex-1">
                      {l.type === 'text' ? l.text : l.name}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        moveLayer(l.id, 'up');
                      }}
                      title="للأمام"
                      className="p-1 rounded hover:bg-white"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        moveLayer(l.id, 'down');
                      }}
                      title="للخلف"
                      className="p-1 rounded hover:bg-white"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(l.id, { visible: !l.visible });
                      }}
                      title={l.visible ? 'إخفاء' : 'إظهار'}
                      className="p-1 rounded hover:bg-white"
                    >
                      {l.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-slate-400" />}
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(l.id, { locked: !l.locked });
                      }}
                      title={l.locked ? 'فك القفل' : 'قفل'}
                      className="p-1 rounded hover:bg-white"
                    >
                      {l.locked ? <Lock className="w-3 h-3 text-amber-600" /> : <Unlock className="w-3 h-3" />}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {showGuides && (
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px]">
              <div>
                <label className="text-slate-500">هامش الأمان (مم)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={safeMarginMm}
                  onChange={(e) => setSafeMarginMm(Math.max(0, Number(e.target.value)))}
                  className="w-full mt-0.5 rounded-lg border border-slate-200 px-2 py-1"
                />
              </div>
              <div>
                <label className="text-slate-500">النزف (مم)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={bleedMm}
                  onChange={(e) => setBleedMm(Math.max(0, Number(e.target.value)))}
                  className="w-full mt-0.5 rounded-lg border border-slate-200 px-2 py-1"
                />
              </div>
            </div>
          )}
        </div>

        {/* Center canvas */}
        <div
          ref={canvasHostRef}
          className="lg:col-span-6 rounded-2xl border border-slate-200 bg-slate-200/70 p-4 flex flex-col items-center justify-center min-h-[480px] overflow-hidden"
        >
          <div
            className="shadow-xl bg-white"
            style={{
              width: Math.round(canvasW * previewScale),
              height: Math.round(canvasH * previewScale),
            }}
          >
            <Stage
              ref={stageRef}
              width={canvasW}
              height={canvasH}
              scaleX={previewScale}
              scaleY={previewScale}
              style={{
                width: Math.round(canvasW * previewScale),
                height: Math.round(canvasH * previewScale),
              }}
              onMouseDown={(e) => {
                if (e.target === e.target.getStage() || e.target.name() === 'bg-rect') {
                  setSelectedId(null);
                }
              }}
            >
              <Layer>
                <KonvaRect
                  name="bg-rect"
                  x={0}
                  y={0}
                  width={canvasW}
                  height={canvasH}
                  fill={bgColor}
                />
                {bgImage && (
                  <KonvaImage
                    name="bg-rect"
                    image={bgImage}
                    x={0}
                    y={0}
                    width={canvasW}
                    height={canvasH}
                  />
                )}

                {layers.map((layer) => {
                  if (!layer.visible) return null;
                  if (layer.type === 'rect') {
                    return (
                      <KonvaRect
                        key={layer.id}
                        ref={(n) => {
                          nodeRefs.current[layer.id] = n;
                        }}
                        x={layer.x}
                        y={layer.y}
                        width={layer.width}
                        height={layer.height}
                        rotation={layer.rotation}
                        scaleX={layer.scaleX}
                        scaleY={layer.scaleY}
                        opacity={layer.opacity}
                        fill={layer.fill}
                        stroke={layer.strokeWidth > 0 ? layer.stroke : undefined}
                        strokeWidth={layer.strokeWidth}
                        cornerRadius={layer.cornerRadius}
                        draggable={!layer.locked}
                        onClick={() => setSelectedId(layer.id)}
                        onTap={() => setSelectedId(layer.id)}
                        onDragEnd={(e) => updateLayer(layer.id, { x: e.target.x(), y: e.target.y() })}
                        onTransformEnd={(e) => {
                          const node = e.target;
                          updateLayer(layer.id, {
                            x: node.x(),
                            y: node.y(),
                            rotation: node.rotation(),
                            scaleX: node.scaleX(),
                            scaleY: node.scaleY(),
                          });
                        }}
                      />
                    );
                  }

                  if (layer.type === 'image') {
                    const img = loadedImages[layer.assetId];
                    if (!img) return null;
                    return (
                      <KonvaImage
                        key={layer.id}
                        ref={(n) => {
                          nodeRefs.current[layer.id] = n;
                        }}
                        image={img}
                        x={layer.x}
                        y={layer.y}
                        width={layer.width}
                        height={layer.height}
                        rotation={layer.rotation}
                        scaleX={layer.scaleX}
                        scaleY={layer.scaleY}
                        opacity={layer.opacity}
                        draggable={!layer.locked}
                        onClick={() => setSelectedId(layer.id)}
                        onTap={() => setSelectedId(layer.id)}
                        onDragEnd={(e) => updateLayer(layer.id, { x: e.target.x(), y: e.target.y() })}
                        onTransformEnd={(e) => {
                          const node = e.target;
                          updateLayer(layer.id, {
                            x: node.x(),
                            y: node.y(),
                            rotation: node.rotation(),
                            scaleX: node.scaleX(),
                            scaleY: node.scaleY(),
                          });
                        }}
                      />
                    );
                  }

                  // Text layer with optional background box and proper Arabic shaping via browser Canvas 2D
                  const textHeightEstimate =
                    Math.max(1, layer.text.split('\n').length) * layer.fontSize * layer.lineHeight +
                    layer.backgroundPadding * 2;
                  return (
                    <Group
                      key={layer.id}
                      ref={(n) => {
                        nodeRefs.current[layer.id] = n;
                      }}
                      x={layer.x}
                      y={layer.y}
                      rotation={layer.rotation}
                      scaleX={layer.scaleX}
                      scaleY={layer.scaleY}
                      opacity={layer.opacity}
                      draggable={!layer.locked}
                      onClick={() => setSelectedId(layer.id)}
                      onTap={() => setSelectedId(layer.id)}
                      onDragEnd={(e) => updateLayer(layer.id, { x: e.target.x(), y: e.target.y() })}
                      onTransformEnd={(e) => {
                        const node = e.target;
                        updateLayer(layer.id, {
                          x: node.x(),
                          y: node.y(),
                          rotation: node.rotation(),
                          scaleX: node.scaleX(),
                          scaleY: node.scaleY(),
                        });
                      }}
                    >
                      {layer.backgroundEnabled && (
                        <KonvaRect
                          x={-layer.backgroundPadding}
                          y={-layer.backgroundPadding}
                          width={layer.width + layer.backgroundPadding * 2}
                          height={textHeightEstimate}
                          fill={layer.backgroundColor}
                          cornerRadius={layer.backgroundRadius}
                        />
                      )}
                      <KonvaText
                        text={layer.text}
                        width={layer.width}
                        fontFamily={`'${layer.fontFamily}', 'Cairo', sans-serif`}
                        fontSize={layer.fontSize}
                        fontStyle={layer.fontWeight}
                        fill={layer.fill}
                        align={layer.align}
                        direction={layer.direction}
                        lineHeight={layer.lineHeight}
                        letterSpacing={layer.letterSpacing}
                        stroke={layer.strokeWidth > 0 ? layer.stroke : undefined}
                        strokeWidth={layer.strokeWidth}
                        shadowEnabled={layer.shadowEnabled}
                        shadowColor={layer.shadowColor}
                        shadowBlur={layer.shadowBlur}
                        shadowOffsetX={layer.shadowOffsetX}
                        shadowOffsetY={layer.shadowOffsetY}
                      />
                    </Group>
                  );
                })}

                {showGuides && (
                  <>
                    {safePx > 0 && (
                      <KonvaRect
                        x={safePx}
                        y={safePx}
                        width={Math.max(0, canvasW - safePx * 2)}
                        height={Math.max(0, canvasH - safePx * 2)}
                        stroke="#0284c7"
                        strokeWidth={2}
                        dash={[10, 8]}
                        listening={false}
                      />
                    )}
                    {bleedPx > 0 && (
                      <KonvaRect
                        x={bleedPx}
                        y={bleedPx}
                        width={Math.max(0, canvasW - bleedPx * 2)}
                        height={Math.max(0, canvasH - bleedPx * 2)}
                        stroke="#e11d48"
                        strokeWidth={2}
                        dash={[6, 6]}
                        listening={false}
                      />
                    )}
                  </>
                )}

                <Transformer ref={transformerRef} rotateEnabled={true} />
              </Layer>
            </Stage>
          </div>
          <div className="mt-2 text-[11px] text-slate-600 arabic-numerals-tabular">
            مقاس اللوحة: {canvasW}×{canvasH} px • حفظ تلقائي فعّال • النصوص تبقى قابلة للتعديل حتى التصدير
          </div>
        </div>

        {/* Left panel: Layer properties */}
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">خصائص العنصر المحدد</h2>
            {selectedLayer && (
              <div className="flex gap-1">
                <button
                  onClick={() => duplicateLayer(selectedLayer.id)}
                  title="نسخ"
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => deleteLayer(selectedLayer.id)}
                  title="حذف"
                  className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {!selectedLayer ? (
            <p className="text-xs text-slate-500 leading-relaxed">
              انقر على أي نص أو شكل أو صورة داخل اللوحة لتعديل خصائصه، أو أضف نصاً عربياً جديداً من الأعلى.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {selectedLayer.type === 'text' && (
                <>
                  <div>
                    <label className="font-semibold text-slate-600">النص (يدعم العربية والخلط مع الإنجليزية)</label>
                    <textarea
                      rows={3}
                      dir={selectedLayer.direction}
                      value={selectedLayer.text}
                      onChange={(e) => updateLayer(selectedLayer.id, { text: e.target.value })}
                      className="w-full mt-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-semibold text-slate-600">الخط</label>
                      <select
                        value={selectedLayer.fontFamily}
                        onChange={(e) => updateLayer(selectedLayer.id, { fontFamily: e.target.value })}
                        className="w-full mt-1 rounded-lg border border-slate-300 px-2 py-1.5"
                      >
                        {ARABIC_FONTS.map((f) => (
                          <option key={f} value={f}>{f}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600">الحجم</label>
                      <input
                        type="number"
                        min={12}
                        max={280}
                        value={selectedLayer.fontSize}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { fontSize: Math.max(12, Number(e.target.value)) })
                        }
                        className="w-full mt-1 rounded-lg border border-slate-300 px-2 py-1.5"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="font-semibold text-slate-600">اللون</label>
                      <input
                        type="color"
                        value={selectedLayer.fill}
                        onChange={(e) => updateLayer(selectedLayer.id, { fill: e.target.value })}
                        className="w-full h-8 mt-1 rounded border border-slate-200 cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600">المحاذاة</label>
                      <select
                        value={selectedLayer.align}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { align: e.target.value as TextEditorLayer['align'] })
                        }
                        className="w-full mt-1 rounded-lg border border-slate-300 px-1.5 py-1.5"
                      >
                        <option value="right">يمين</option>
                        <option value="center">وسط</option>
                        <option value="left">يسار</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600">الاتجاه</label>
                      <select
                        value={selectedLayer.direction}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { direction: e.target.value as 'rtl' | 'ltr' })
                        }
                        className="w-full mt-1 rounded-lg border border-slate-300 px-1.5 py-1.5"
                      >
                        <option value="rtl">RTL</option>
                        <option value="ltr">LTR</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-semibold text-slate-600">حد خارجي (Stroke)</label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={selectedLayer.strokeWidth}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { strokeWidth: Math.max(0, Number(e.target.value)) })
                        }
                        className="w-full mt-1 rounded-lg border border-slate-300 px-2 py-1"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600">لون الحد</label>
                      <input
                        type="color"
                        value={selectedLayer.stroke}
                        onChange={(e) => updateLayer(selectedLayer.id, { stroke: e.target.value })}
                        className="w-full h-7 mt-1 rounded border border-slate-200 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-semibold text-slate-600">تباعد الأسطر</label>
                      <input
                        type="number"
                        min={0.8}
                        max={3}
                        step={0.1}
                        value={selectedLayer.lineHeight}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { lineHeight: Math.max(0.8, Number(e.target.value)) })
                        }
                        className="w-full mt-1 rounded-lg border border-slate-300 px-2 py-1"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600">عرض الصندوق</label>
                      <input
                        type="number"
                        min={80}
                        max={canvasW * 2}
                        value={Math.round(selectedLayer.width)}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { width: Math.max(80, Number(e.target.value)) })
                        }
                        className="w-full mt-1 rounded-lg border border-slate-300 px-2 py-1"
                      />
                    </div>
                  </div>
                  <label className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-2 cursor-pointer">
                    <span className="font-semibold">ظل للنص</span>
                    <input
                      type="checkbox"
                      checked={selectedLayer.shadowEnabled}
                      onChange={(e) => updateLayer(selectedLayer.id, { shadowEnabled: e.target.checked })}
                      className="accent-indigo-700"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-2 cursor-pointer">
                    <span className="font-semibold">خلفية للنص</span>
                    <input
                      type="checkbox"
                      checked={selectedLayer.backgroundEnabled}
                      onChange={(e) => updateLayer(selectedLayer.id, { backgroundEnabled: e.target.checked })}
                      className="accent-indigo-700"
                    />
                  </label>
                  {selectedLayer.backgroundEnabled && (
                    <div className="flex items-center gap-2">
                      <span>لون الخلفية:</span>
                      <input
                        type="color"
                        value={selectedLayer.backgroundColor}
                        onChange={(e) => updateLayer(selectedLayer.id, { backgroundColor: e.target.value })}
                        className="w-8 h-7 rounded border border-slate-200"
                      />
                    </div>
                  )}
                </>
              )}

              {selectedLayer.type === 'rect' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-semibold text-slate-600">لون التعبئة</label>
                    <input
                      type="color"
                      value={selectedLayer.fill}
                      onChange={(e) => updateLayer(selectedLayer.id, { fill: e.target.value })}
                      className="w-full h-8 mt-1 rounded border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600">استدارة الحواف</label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={selectedLayer.cornerRadius}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { cornerRadius: Math.max(0, Number(e.target.value)) })
                      }
                      className="w-full mt-1 rounded-lg border border-slate-300 px-2 py-1"
                    />
                  </div>
                </div>
              )}

              <div>
                <div className="flex justify-between font-semibold text-slate-600 mb-1">
                  <span>الشفافية</span>
                  <span>{Math.round(selectedLayer.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={selectedLayer.opacity}
                  onChange={(e) => updateLayer(selectedLayer.id, { opacity: Number(e.target.value) })}
                  className="w-full accent-indigo-700"
                />
              </div>
              <div>
                <div className="flex justify-between font-semibold text-slate-600 mb-1">
                  <span>التدوير</span>
                  <span>{Math.round(selectedLayer.rotation)}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={Math.round(selectedLayer.rotation)}
                  onChange={(e) => updateLayer(selectedLayer.id, { rotation: Number(e.target.value) })}
                  className="w-full accent-indigo-700"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
