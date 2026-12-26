import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  X,
  Upload,
  Layers,
  Image as ImageIcon,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import type { ProjectAssetRecord } from '../types/studio';
import { formatBytes } from '../lib/units';

export function useBlobUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(blob);
    setUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [blob]);
  return url;
}

export const ToastContainer: React.FC = () => {
  const toasts = useStudioStore((s) => s.toasts);
  const dismiss = useStudioStore((s) => s.dismissToast);
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => {
        const styles =
          t.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : t.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-950'
              : t.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-white border-slate-200 text-slate-900';
        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'error'
              ? XCircle
              : t.type === 'warning'
                ? AlertTriangle
                : Info;
        const iconColor =
          t.type === 'success'
            ? 'text-emerald-600'
            : t.type === 'error'
              ? 'text-red-600'
              : t.type === 'warning'
                ? 'text-amber-600'
                : 'text-teal-600';

        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ${styles}`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-sm">{t.title}</div>
              {t.description && (
                <div className="text-xs opacity-85 mt-0.5 leading-relaxed">{t.description}</div>
              )}
            </div>
            <button
              onClick={() => dismiss(t.id)}
              aria-label="إغلاق التنبيه"
              className="opacity-60 hover:opacity-100 p-0.5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export const EmptyImageState: React.FC<{
  title: string;
  description: string;
  onFileSelected: (file: File) => void;
  secondaryAction?: { label: string; onClick: () => void };
}> = ({ title, description, onFileSelected, secondaryAction }) => {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white p-10 text-center">
      <div className="w-14 h-14 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mb-4">
        <ImageIcon className="w-7 h-7" />
      </div>
      <h3 className="text-lg font-bold text-slate-900">{title}</h3>
      <p className="text-sm text-slate-600 mt-1.5 max-w-md leading-relaxed">{description}</p>
      <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
        <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition">
          <Upload className="w-4 h-4" />
          <span>فتح صورة من الجهاز</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onFileSelected(file);
              e.target.value = '';
            }}
          />
        </label>
        {secondaryAction && (
          <button
            onClick={secondaryAction.onClick}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            {secondaryAction.label}
          </button>
        )}
      </div>
    </div>
  );
};

export const AssetVersionsStrip: React.FC<{
  assets: ProjectAssetRecord[];
  activeAssetId: string | null;
  onSelect: (id: string) => void;
}> = ({ assets, activeAssetId, onSelect }) => {
  if (assets.length === 0) return null;
  const originLabel: Record<ProjectAssetRecord['origin'], string> = {
    upload: 'الأصل',
    generated: 'مولّدة',
    upscaled: 'مكبّرة',
    edited: 'محرّرة',
    'mock-test': 'اختبار فقط',
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 mb-2">
        <Layers className="w-3.5 h-3.5 text-teal-700" />
        <span>نسخ المشروع المحفوظة ({assets.length}) — يُحفظ الأصل دائماً دون استبدال</span>
      </div>
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {assets.map((asset) => {
          const isSelected = asset.id === activeAssetId;
          return (
            <button
              key={asset.id}
              onClick={() => onSelect(asset.id)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-right transition ${
                isSelected
                  ? 'border-teal-600 bg-teal-50 text-teal-950'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <span className="max-w-[140px] truncate">{asset.name}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] ${
                    asset.origin === 'mock-test'
                      ? 'bg-amber-100 text-amber-800'
                      : asset.isOriginal
                        ? 'bg-slate-200 text-slate-800'
                        : 'bg-teal-100 text-teal-800'
                  }`}
                >
                  {asset.isOriginal ? 'أصل' : originLabel[asset.origin]}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 arabic-numerals-tabular">
                {asset.width}×{asset.height} px • {formatBytes(asset.sizeBytes)}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
