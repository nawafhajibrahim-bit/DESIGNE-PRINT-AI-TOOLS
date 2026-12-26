import React, { useMemo, useRef, useState } from 'react';
import {
  LayoutGrid,
  Plus,
  Trash2,
  RefreshCw,
  Download,
  Image as ImageIcon,
  ZoomIn,
  ZoomOut,
  RotateCw,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { solveNesting, validateNestingLayout } from './engine';
import { exportNestingToPdf } from './exportPdf';
import type { NestingDesignInput, NestingResult, PlacedPiece } from './types';
import { fromMm, roundClean, toMm, uid } from '../../lib/units';
import { triggerBlobDownload } from '../../lib/imageUtils';
import type { LengthUnit } from '../../types/studio';

const PALETTE = ['#0d9488', '#2563eb', '#7c3aed', '#d97706', '#059669', '#db2777', '#4f46e5', '#0284c7'];

const ALGO_LABELS: Record<NestingResult['algorithmUsed'], string> = {
  'maxrects-bssf': 'MaxRects (أقصر جانب متبقٍ)',
  'maxrects-baf': 'MaxRects (أقل مساحة متبقية)',
  'maxrects-bl': 'MaxRects (أسفل-يسار)',
  'skyline-bl': 'Skyline (أفق السطح)',
  'guillotine-bssf': 'Guillotine (قطع مستقيم)',
};

export const NestingView: React.FC = () => {
  const activeProject = useStudioStore((s) => s.activeProject);
  const persistActiveProject = useStudioStore((s) => s.persistActiveProject);
  const pushToast = useStudioStore((s) => s.pushToast);

  const draft = activeProject?.nesting;
  const [mode, setMode] = useState<'roll' | 'sheet'>(draft?.mode ?? 'roll');
  const [unit, setUnit] = useState<LengthUnit>(draft?.unit ?? 'cm');
  const [materialWidthMm, setMaterialWidthMm] = useState(draft?.materialWidthMm ?? 1000);
  const [materialHeightMm, setMaterialHeightMm] = useState(draft?.materialHeightMm ?? 1000);
  const [marginTopMm, setMarginTopMm] = useState(draft?.marginTopMm ?? 10);
  const [marginRightMm, setMarginRightMm] = useState(draft?.marginRightMm ?? 10);
  const [marginBottomMm, setMarginBottomMm] = useState(draft?.marginBottomMm ?? 10);
  const [marginLeftMm, setMarginLeftMm] = useState(draft?.marginLeftMm ?? 10);
  const [gapMm, setGapMm] = useState(draft?.gapMm ?? 5);
  const [designs, setDesigns] = useState<NestingDesignInput[]>(
    draft?.designs ?? [
      { id: uid('des'), name: 'ملصق 10×10', widthMm: 100, heightMm: 100, quantity: 6, allowRotate: true, color: PALETTE[0] },
      { id: uid('des'), name: 'بوستر 30×40', widthMm: 300, heightMm: 400, quantity: 2, allowRotate: true, color: PALETTE[1] },
    ]
  );

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [noGoZones, setNoGoZones] = useState(draft?.noGoZones ?? []);
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [manualResult, setManualResult] = useState<NestingResult | null>(null);
  const [seedTick, setSeedTick] = useState(0);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const inputPayload = useMemo(
    () => ({
      mode,
      materialWidthMm,
      materialHeightMm,
      marginTopMm,
      marginRightMm,
      marginBottomMm,
      marginLeftMm,
      gapMm,
      unit,
      designs,
      noGoZones,
    }),
    [mode, materialWidthMm, materialHeightMm, marginTopMm, marginRightMm, marginBottomMm, marginLeftMm, gapMm, unit, designs, noGoZones]
  );

  const computedOutcome = useMemo<{ result: NestingResult | null; error: string | null }>(() => {
    void seedTick;
    try {
      return { result: solveNesting(inputPayload), error: null };
    } catch (err) {
      return { result: null, error: err instanceof Error ? err.message : 'تعذّر حساب الترتيب.' };
    }
  }, [inputPayload, seedTick]);

  const result = manualResult ?? computedOutcome.result;
  const solveError = computedOutcome.error;

  const persistDraft = () => {
    if (!activeProject) return;
    void persistActiveProject((prev) => ({
      ...prev,
      nesting: {
        mode,
        materialWidthMm,
        materialHeightMm,
        marginTopMm,
        marginRightMm,
        marginBottomMm,
        marginLeftMm,
        gapMm,
        unit,
        designs,
        noGoZones,
      },
    }));
  };

  const handleRearrange = () => {
    setManualResult(null);
    setSelectedPieceId(null);
    setActiveSheetIndex(0);
    setSeedTick((t) => t + 1);
    persistDraft();
    pushToast({ type: 'success', title: 'تمت إعادة الترتيب ومقارنة الخوارزميات' });
  };

  const addDesign = () => {
    setManualResult(null);
    setDesigns((prev) => [
      ...prev,
      {
        id: uid('des'),
        name: `تصميم ${prev.length + 1}`,
        widthMm: 150,
        heightMm: 100,
        quantity: 2,
        allowRotate: true,
        color: PALETTE[prev.length % PALETTE.length],
      },
    ]);
  };

  const updateDesign = (id: string, patch: Partial<NestingDesignInput>) => {
    setManualResult(null);
    setDesigns((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const removeDesign = (id: string) => {
    setManualResult(null);
    setDesigns((prev) => prev.filter((d) => d.id !== id));
  };

  const addNoGoZone = () => {
    setManualResult(null);
    setNoGoZones((prev) => [
      ...prev,
      { id: uid('ng'), label: `منطقة ممنوعة ${prev.length + 1}`, xMm: 20, yMm: 20, widthMm: 80, heightMm: 50 },
    ]);
  };

  const nudgeSelectedPiece = (dxMm: number, dyMm: number) => {
    if (!result || !selectedPieceId) return;
    const nextPlaced: PlacedPiece[] = result.placed.map((p) => {
      if (p.instanceId !== selectedPieceId) return p;
      const nx = Math.max(0, roundClean(p.xMm + dxMm, 1));
      const ny = Math.max(0, roundClean(p.yMm + dyMm, 1));
      return {
        ...p,
        xMm: nx,
        yMm: ny,
        fx: Math.round(nx * 10),
        fy: Math.round(ny * 10),
      };
    });
    const issues = validateNestingLayout(
      result.inputSnapshot,
      nextPlaced,
      result.unplacedCount,
      result.requiredCount,
      result.rollLengthMm
    );
    setManualResult({
      ...result,
      placed: nextPlaced,
      validationIssues: issues,
      isValid: issues.length === 0,
    });
  };

  const handleExportPdf = async () => {
    if (!result) return;
    try {
      const pdfRes = await exportNestingToPdf(result);
      triggerBlobDownload(
        pdfRes.blob,
        `nesting_${result.mode}_${Math.round(result.materialWidthMm)}x${Math.round(result.rollLengthMm)}mm.pdf`
      );
      pushToast({
        type: 'success',
        title: 'تم تصدير مخطط Nesting بصيغة PDF بمقاس حقيقي',
        description: `عدد الصفحات: ${pdfRes.pages.length} | المقياس: 1:1 (${Math.round(result.materialWidthMm)} مم عرض).`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'تعذّر تصدير PDF',
        description: err instanceof Error ? err.message : 'تحقق من أبعاد الرول.',
      });
    }
  };

  const handleExportPng = () => {
    const svg = svgRef.current;
    if (!svg || !result) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svg);
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1400;
      canvas.height = Math.max(400, Math.round((img.height / img.width) * 1400));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (blob) triggerBlobDownload(blob, `nesting_preview_${result.mode}.png`);
          URL.revokeObjectURL(url);
        }, 'image/png');
      } else {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      pushToast({ type: 'error', title: 'تعذّر تصدير معاينة PNG' });
    };
    img.src = url;
  };

  const currentSheet = result?.sheets[Math.min(activeSheetIndex, Math.max(0, (result?.sheets.length ?? 1) - 1))];
  const viewW = currentSheet?.widthMm ?? materialWidthMm;
  const viewH = Math.max(currentSheet?.heightMm ?? materialHeightMm, 100);
  const sheetPieces = result ? result.placed.filter((p) => p.sheetIndex === (currentSheet?.sheetIndex ?? 0)) : [];
  const selectedPiece = result?.placed.find((p) => p.instanceId === selectedPieceId) ?? null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <LayoutGrid className="w-6 h-6 text-amber-700" />
            <span>صف وترتيب للطباعة (Nesting)</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            ترتيب هندسي دقيق بوحدة داخلية صحيحة (0.1 مم) لمنع أخطاء التداخل، مع مقارنة عدة خوارزميات وتصدير PDF بمقاس فعلي.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleRearrange}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-sm font-bold"
          >
            <RefreshCw className="w-4 h-4" />
            <span>إعادة ترتيب وحفظ</span>
          </button>
          <button
            onClick={() => void handleExportPdf()}
            disabled={!result}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white px-4 py-2 text-sm font-bold"
          >
            <Download className="w-4 h-4" />
            <span>تصدير PDF حقيقي</span>
          </button>
          <button
            onClick={handleExportPng}
            disabled={!result}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-800"
          >
            <ImageIcon className="w-4 h-4" />
            <span>PNG للمعاينة</span>
          </button>
        </div>
      </div>

      {solveError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 shrink-0 text-red-600" />
          <span>{solveError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Inputs */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex rounded-xl bg-slate-100 p-1">
                <button
                  onClick={() => {
                    setMode('roll');
                    setManualResult(null);
                  }}
                  className={`rounded-lg px-4 py-1.5 text-xs font-bold ${
                    mode === 'roll' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  رول (Roll)
                </button>
                <button
                  onClick={() => {
                    setMode('sheet');
                    setManualResult(null);
                  }}
                  className={`rounded-lg px-4 py-1.5 text-xs font-bold ${
                    mode === 'sheet' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  أوراق (Sheets)
                </button>
              </div>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as LengthUnit)}
                aria-label="وحدة القياس"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="mm">مم (mm)</option>
                <option value="cm">سم (cm)</option>
                <option value="m">متر (m)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  عرض {mode === 'roll' ? 'الرول' : 'الورقة'} ({unit})
                </label>
                <input
                  type="number"
                  min={0.1}
                  step="any"
                  value={fromMm(materialWidthMm, unit)}
                  onChange={(e) => {
                    setMaterialWidthMm(toMm(Math.max(0.1, Number(e.target.value)), unit));
                    setManualResult(null);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {mode === 'sheet' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ارتفاع الورقة ({unit})
                  </label>
                  <input
                    type="number"
                    min={0.1}
                    step="any"
                    value={fromMm(materialHeightMm, unit)}
                    onChange={(e) => {
                      setMaterialHeightMm(toMm(Math.max(0.1, Number(e.target.value)), unit));
                      setManualResult(null);
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    الفاصل بين القطع (مم)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={gapMm}
                    onChange={(e) => {
                      setGapMm(Math.max(0, Number(e.target.value)));
                      setManualResult(null);
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>

            {mode === 'sheet' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  الفاصل بين القطع (مم)
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={gapMm}
                  onChange={(e) => {
                    setGapMm(Math.max(0, Number(e.target.value)));
                    setManualResult(null);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}

            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'أعلى (مم)', val: marginTopMm, set: setMarginTopMm },
                { label: 'يمين (مم)', val: marginRightMm, set: setMarginRightMm },
                { label: 'أسفل (مم)', val: marginBottomMm, set: setMarginBottomMm },
                { label: 'يسار (مم)', val: marginLeftMm, set: setMarginLeftMm },
              ].map((m) => (
                <div key={m.label}>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{m.label}</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={m.val}
                    onChange={(e) => {
                      m.set(Math.max(0, Number(e.target.value)));
                      setManualResult(null);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">التصاميم والكميات ({designs.length})</h2>
                <button
                  onClick={addDesign}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 px-2.5 py-1 text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة تصميم</span>
                </button>
              </div>
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pl-1">
                {designs.map((d) => (
                  <div key={d.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded shrink-0"
                        style={{ backgroundColor: d.color }}
                      />
                      <input
                        type="text"
                        value={d.name}
                        onChange={(e) => updateDesign(d.id, { name: e.target.value })}
                        className="flex-1 bg-white rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold"
                      />
                      <button
                        onClick={() => removeDesign(d.id)}
                        disabled={designs.length === 1}
                        aria-label="حذف التصميم"
                        className="text-red-600 hover:bg-red-50 disabled:opacity-30 p-1 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-500">عرض ({unit})</label>
                        <input
                          type="number"
                          min={0.1}
                          step="any"
                          value={fromMm(d.widthMm, unit)}
                          onChange={(e) =>
                            updateDesign(d.id, { widthMm: toMm(Math.max(0.1, Number(e.target.value)), unit) })
                          }
                          className="w-full bg-white rounded-lg border border-slate-200 px-2 py-1 text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500">ارتفاع ({unit})</label>
                        <input
                          type="number"
                          min={0.1}
                          step="any"
                          value={fromMm(d.heightMm, unit)}
                          onChange={(e) =>
                            updateDesign(d.id, { heightMm: toMm(Math.max(0.1, Number(e.target.value)), unit) })
                          }
                          className="w-full bg-white rounded-lg border border-slate-200 px-2 py-1 text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500">الكمية</label>
                        <input
                          type="number"
                          min={1}
                          step={1}
                          value={d.quantity}
                          onChange={(e) =>
                            updateDesign(d.id, { quantity: Math.max(1, Math.floor(Number(e.target.value))) })
                          }
                          className="w-full bg-white rounded-lg border border-slate-200 px-2 py-1 text-xs"
                        />
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={d.allowRotate}
                        onChange={(e) => updateDesign(d.id, { allowRotate: e.target.checked })}
                        className="accent-teal-700"
                      />
                      <span>السماح بالتدوير 90°</span>
                    </label>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs font-bold text-amber-700 hover:underline"
            >
              {showAdvanced ? 'إخفاء المناطق الممنوعة' : 'المناطق الممنوعة (متقدم)'}
            </button>
            {showAdvanced && (
              <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">مناطق محظورة للطباعة</span>
                  <button
                    onClick={addNoGoZone}
                    className="text-xs font-bold text-teal-700 hover:underline"
                  >
                    + إضافة منطقة
                  </button>
                </div>
                {noGoZones.map((z) => (
                  <div key={z.id} className="grid grid-cols-5 gap-1.5 items-center text-[10px]">
                    <input
                      type="number"
                      min={0}
                      value={z.xMm}
                      onChange={(e) =>
                        setNoGoZones((prev) =>
                          prev.map((item) => (item.id === z.id ? { ...item, xMm: Number(e.target.value) } : item))
                        )
                      }
                      placeholder="X"
                      className="rounded border border-slate-300 bg-white px-1.5 py-1"
                    />
                    <input
                      type="number"
                      min={0}
                      value={z.yMm}
                      onChange={(e) =>
                        setNoGoZones((prev) =>
                          prev.map((item) => (item.id === z.id ? { ...item, yMm: Number(e.target.value) } : item))
                        )
                      }
                      placeholder="Y"
                      className="rounded border border-slate-300 bg-white px-1.5 py-1"
                    />
                    <input
                      type="number"
                      min={1}
                      value={z.widthMm}
                      onChange={(e) =>
                        setNoGoZones((prev) =>
                          prev.map((item) =>
                            item.id === z.id ? { ...item, widthMm: Math.max(1, Number(e.target.value)) } : item
                          )
                        )
                      }
                      placeholder="W"
                      className="rounded border border-slate-300 bg-white px-1.5 py-1"
                    />
                    <input
                      type="number"
                      min={1}
                      value={z.heightMm}
                      onChange={(e) =>
                        setNoGoZones((prev) =>
                          prev.map((item) =>
                            item.id === z.id ? { ...item, heightMm: Math.max(1, Number(e.target.value)) } : item
                          )
                        )
                      }
                      placeholder="H"
                      className="rounded border border-slate-300 bg-white px-1.5 py-1"
                    />
                    <button
                      onClick={() => setNoGoZones((prev) => prev.filter((item) => item.id !== z.id))}
                      className="text-red-600 text-center font-bold"
                    >
                      حذف
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Preview & Metrics */}
        <div className="lg:col-span-7 space-y-4">
          {result && (
            <>
              {/* Metrics summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">الموضوع / المطلوب</div>
                  <div className="text-lg font-extrabold text-slate-900 arabic-numerals-tabular mt-0.5">
                    {result.placedCount} / {result.requiredCount}
                  </div>
                  {result.unplacedCount > 0 && (
                    <div className="text-[11px] font-bold text-red-600">لم تتسع: {result.unplacedCount}</div>
                  )}
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">
                    {mode === 'roll' ? 'طول الرول المستخدم' : 'عدد الأوراق'}
                  </div>
                  <div className="text-lg font-extrabold text-slate-900 arabic-numerals-tabular mt-0.5">
                    {mode === 'roll'
                      ? `${roundClean(result.rollLengthMm / 10, 1)} سم`
                      : `${result.sheetCount} ورقة`}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">نسبة الاستغلال</div>
                  <div className="text-lg font-extrabold text-teal-700 arabic-numerals-tabular mt-0.5">
                    {result.utilizationPct}%
                  </div>
                  <div className="text-[10px] text-slate-500 arabic-numerals-tabular">
                    هدر: {roundClean(result.wasteAreaMm2 / 100, 1)} سم²
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">القطع المدورة 90°</div>
                  <div className="text-lg font-extrabold text-rose-700 arabic-numerals-tabular mt-0.5">
                    {result.rotatedCount}
                  </div>
                  <div className="text-[10px] text-slate-500">مميّزة بإطار أحمر</div>
                </div>
              </div>

              {/* Validation & info bar */}
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold">
                    {result.isValid ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" />
                        لا يوجد تداخل أو خروج عن الحدود
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700">
                        <AlertTriangle className="w-4 h-4" />
                        {result.validationIssues[0]?.message}
                      </span>
                    )}
                  </div>
                  <span className="text-slate-500">
                    الخوارزمية المختارة (تقريبية): <strong>{ALGO_LABELS[result.algorithmUsed]}</strong> (قورنت {result.triedCandidates} محاولة)
                  </span>
                </div>
                {result.warnings.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {result.warnings.map((w, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-amber-900"
                      >
                        <Info className="w-3.5 h-3.5 shrink-0" />
                        {w}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Interactive SVG Canvas */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                      <span className="w-3 h-3 rounded-xs border-2 border-red-600 bg-red-50 inline-block" />
                      قطعة مدورة 90° (سهم أحمر)
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-500">
                      <span className="w-3 h-3 rounded-xs border border-dashed border-slate-400 inline-block" />
                      حدود الهوامش
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {result.sheets.length > 1 && (
                      <div className="flex items-center gap-1 ml-2">
                        {result.sheets.map((s) => (
                          <button
                            key={s.sheetIndex}
                            onClick={() => setActiveSheetIndex(s.sheetIndex)}
                            className={`rounded-lg px-2 py-1 text-xs font-bold ${
                              activeSheetIndex === s.sheetIndex
                                ? 'bg-teal-700 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            ورقة {s.sheetIndex + 1}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      onClick={() => setZoom((z) => Math.max(0.4, roundClean(z - 0.2, 1)))}
                      aria-label="تصغير"
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-bold arabic-numerals-tabular w-11 text-center">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      onClick={() => setZoom((z) => Math.min(3, roundClean(z + 0.2, 1)))}
                      aria-label="تكبير"
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="overflow-auto rounded-xl bg-slate-100 border border-slate-200 p-4 max-h-[520px] flex justify-center">
                  <svg
                    ref={svgRef}
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox={`0 0 ${viewW} ${viewH}`}
                    style={{
                      width: `${Math.min(100, 75 * zoom)}%`,
                      maxWidth: `${viewW * 2}px`,
                      minWidth: '280px',
                      height: 'auto',
                    }}
                    className="shadow-md bg-white rounded-sm"
                  >
                    {/* Sheet background */}
                    <rect x={0} y={0} width={viewW} height={viewH} fill="#ffffff" stroke="#94a3b8" strokeWidth={Math.max(1, viewW * 0.002)} />
                    {/* Margin guide */}
                    <rect
                      x={marginLeftMm}
                      y={marginTopMm}
                      width={Math.max(0, viewW - marginLeftMm - marginRightMm)}
                      height={Math.max(0, viewH - marginTopMm - marginBottomMm)}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth={Math.max(0.8, viewW * 0.0015)}
                      strokeDasharray={`${Math.max(4, viewW * 0.01)} ${Math.max(4, viewW * 0.008)}`}
                    />
                    {/* No-go zones */}
                    {noGoZones.map((z) => (
                      <g key={z.id}>
                        <rect
                          x={z.xMm}
                          y={z.yMm}
                          width={z.widthMm}
                          height={z.heightMm}
                          fill="#fee2e2"
                          stroke="#dc2626"
                          strokeWidth={Math.max(1, viewW * 0.002)}
                          strokeDasharray="4 2"
                        />
                      </g>
                    ))}
                    {/* Placed pieces */}
                    {sheetPieces.map((p) => {
                      const isSel = p.instanceId === selectedPieceId;
                      const fontSize = Math.max(8, Math.min(p.widthMm / 8, p.heightMm / 4, viewW * 0.032));
                      return (
                        <g
                          key={p.instanceId}
                          onClick={() => setSelectedPieceId(p.instanceId)}
                          style={{ cursor: 'pointer' }}
                        >
                          <rect
                            x={p.xMm}
                            y={p.yMm}
                            width={p.widthMm}
                            height={p.heightMm}
                            fill={p.color}
                            fillOpacity={isSel ? 0.38 : 0.22}
                            stroke={p.rotated ? '#dc2626' : isSel ? '#0f172a' : p.color}
                            strokeWidth={
                              p.rotated || isSel
                                ? Math.max(1.8, viewW * 0.0038)
                                : Math.max(1, viewW * 0.002)
                            }
                          />
                          <text
                            x={p.xMm + p.widthMm / 2}
                            y={p.yMm + p.heightMm / 2}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={fontSize}
                            fontWeight="700"
                            fill={p.rotated ? '#991b1b' : '#0f172a'}
                          >
                            {Math.round(p.widthMm)}×{Math.round(p.heightMm)}
                          </text>
                          {p.rotated && (
                            <g transform={`translate(${p.xMm + p.widthMm - Math.max(12, fontSize * 1.1)}, ${p.yMm + Math.max(12, fontSize * 1.1)})`}>
                              <circle r={Math.max(7, fontSize * 0.7)} fill="#dc2626" />
                              <text
                                textAnchor="middle"
                                dominantBaseline="central"
                                fontSize={Math.max(7, fontSize * 0.65)}
                                fontWeight="800"
                                fill="#ffffff"
                              >
                                ↻
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Selected piece inspector */}
                {selectedPiece && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        <span>{selectedPiece.name}</span>
                        {selectedPiece.rotated && (
                          <span className="inline-flex items-center gap-1 rounded bg-red-100 text-red-800 px-1.5 py-0.5 text-[10px] font-bold">
                            <RotateCw className="w-3 h-3" /> مدورة 90°
                          </span>
                        )}
                      </div>
                      <div className="text-slate-600 arabic-numerals-tabular">
                        الموقع: ({selectedPiece.xMm}، {selectedPiece.yMm}) مم | الأبعاد الفعلية:{' '}
                        {selectedPiece.widthMm}×{selectedPiece.heightMm} مم
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500">تحريك يدوي (5 مم):</span>
                      <button onClick={() => nudgeSelectedPiece(5, 0)} className="rounded bg-white border border-slate-300 px-2 py-1 font-bold hover:bg-slate-100">→</button>
                      <button onClick={() => nudgeSelectedPiece(-5, 0)} className="rounded bg-white border border-slate-300 px-2 py-1 font-bold hover:bg-slate-100">←</button>
                      <button onClick={() => nudgeSelectedPiece(0, -5)} className="rounded bg-white border border-slate-300 px-2 py-1 font-bold hover:bg-slate-100">↑</button>
                      <button onClick={() => nudgeSelectedPiece(0, 5)} className="rounded bg-white border border-slate-300 px-2 py-1 font-bold hover:bg-slate-100">↓</button>
                    </div>
                  </div>
                )}

                {/* Unplaced list */}
                {result.unplaced.length > 0 && (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 space-y-2">
                    <h3 className="text-xs font-bold text-red-900">
                      قطع لم تتسع ({result.unplaced.length}) — لم يتم تصغير أي قطعة تلقائياً
                    </h3>
                    <div className="space-y-1 max-h-36 overflow-y-auto text-xs text-red-800">
                      {result.unplaced.map((u) => (
                        <div key={u.instanceId} className="flex flex-wrap justify-between gap-2 bg-white/70 rounded px-2.5 py-1.5">
                          <span className="font-bold">{u.name} ({u.widthMm}×{u.heightMm} مم)</span>
                          <span>{u.reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
