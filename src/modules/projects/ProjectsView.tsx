import React, { useState } from 'react';
import {
  FolderPlus,
  Copy,
  Trash2,
  Edit3,
  Download,
  Upload,
  FolderOpen,
  Check,
  X,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import {
  exportProjectBackup,
  importProjectBackup,
  parseProjectBackup,
} from '../../db/projectService';
import { sanitizeFilename, triggerBlobDownload } from '../../lib/imageUtils';
import type { ProjectBackupSchema } from '../../types/studio';
import type { z } from 'zod';

type ParsedBackup = z.infer<typeof ProjectBackupSchema>;

export const ProjectsView: React.FC = () => {
  const projects = useStudioStore((s) => s.projects);
  const activeProject = useStudioStore((s) => s.activeProject);
  const createNewProject = useStudioStore((s) => s.createNewProject);
  const openProject = useStudioStore((s) => s.openProject);
  const renameById = useStudioStore((s) => s.renameActiveOrById);
  const duplicateById = useStudioStore((s) => s.duplicateById);
  const deleteById = useStudioStore((s) => s.deleteById);
  const refreshProjects = useStudioStore((s) => s.refreshProjects);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    parsed: ParsedBackup;
    conflictExists: boolean;
  } | null>(null);

  const handleCreate = async () => {
    const title = newName.trim() || `مشروع جديد ${projects.length + 1}`;
    await createNewProject(title);
    setNewName('');
    pushToast({ type: 'success', title: `تم إنشاء المشروع: ${title}` });
  };

  const handleExport = async (projectId: string, projectName: string) => {
    try {
      const blob = await exportProjectBackup(projectId);
      triggerBlobDownload(blob, `${sanitizeFilename(projectName)}.aips-backup.json`);
      pushToast({
        type: 'success',
        title: 'تم تصدير النسخة الاحتياطية',
        description: 'لا تحتوي النسخة الاحتياطية على أي مفاتيح API.',
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'تعذّر تصدير النسخة الاحتياطية',
        description: err instanceof Error ? err.message : 'حدث خطأ غير متوقع.',
      });
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const parsed = await parseProjectBackup(file);
      const conflictExists = projects.some((p) => p.id === parsed.project.id);
      setPendingImport({ parsed, conflictExists });
    } catch {
      pushToast({
        type: 'error',
        title: 'ملف نسخة احتياطية غير صالح',
        description: 'تأكد من اختيار ملف .aips-backup.json تم تصديره من AI Print Studio.',
      });
    }
  };

  const confirmImport = async (mode: 'new-copy' | 'overwrite') => {
    if (!pendingImport) return;
    try {
      const imported = await importProjectBackup(pendingImport.parsed, mode);
      await refreshProjects();
      await openProject(imported.id);
      setPendingImport(null);
      pushToast({ type: 'success', title: `تم استيراد المشروع: ${imported.name}` });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'فشل استيراد النسخة الاحتياطية',
        description: err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ.',
      });
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">إدارة المشاريع والتخزين المحلي</h1>
          <p className="text-sm text-slate-600 mt-1">
            تُحفظ جميع المشاريع والصور الأصلية والنسخ المعالجة محلياً في قاعدة بيانات IndexedDB داخل المتصفح.
          </p>
        </div>
        <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition self-start">
          <Upload className="w-4 h-4 text-teal-700" />
          <span>استيراد نسخة احتياطية</span>
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportFile(file);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {/* Create new project bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
          placeholder="اسم المشروع الجديد (مثال: لوحة افتتاح المتجر)"
          className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
        />
        <button
          onClick={() => void handleCreate()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold px-5 py-2.5 text-sm transition"
        >
          <FolderPlus className="w-4 h-4" />
          <span>إنشاء مشروع جديد</span>
        </button>
      </div>

      {/* Import confirmation modal/banner */}
      {pendingImport && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-bold text-amber-950">
                تأكيد استيراد المشروع: {pendingImport.parsed.project.name}
              </h3>
              <p className="text-sm text-amber-900">
                عدد الصور المرفقة: {pendingImport.parsed.assets.length}.{' '}
                {pendingImport.conflictExists
                  ? 'يوجد مشروع بنفس المعرّف حالياً. لن يُستبدل إلا بعد اختيارك الصريح.'
                  : 'سيُضاف كمشروع جديد في قائمتك دون التأثير على مشاريعك الحالية.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void confirmImport('new-copy')}
              className="rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 text-sm font-semibold"
            >
              استيراد كنسخة جديدة (آمن)
            </button>
            {pendingImport.conflictExists && (
              <button
                onClick={() => void confirmImport('overwrite')}
                className="rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold"
              >
                استبدال المشروع الحالي
              </button>
            )}
            <button
              onClick={() => setPendingImport(null)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Projects list */}
      {projects.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-12 text-center text-slate-600">
          لا توجد مشاريع بعد. أنشئ مشروعاً جديداً بالأعلى أو افتح صورة من الصفحة الرئيسية.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((proj) => {
            const isActive = activeProject?.id === proj.id;
            const isEditing = editingId === proj.id;
            const isDeleting = confirmDeleteId === proj.id;
            return (
              <div
                key={proj.id}
                className={`rounded-2xl border bg-white overflow-hidden shadow-xs flex flex-col ${
                  isActive ? 'border-teal-600 ring-1 ring-teal-600/30' : 'border-slate-200'
                }`}
              >
                <div className="h-36 bg-slate-100 border-b border-slate-100 flex items-center justify-center relative overflow-hidden">
                  {proj.thumbnailDataUrl ? (
                    <img
                      src={proj.thumbnailDataUrl}
                      alt={proj.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xs text-slate-400">بدون معاينة بعد</span>
                  )}
                  {isActive && (
                    <span className="absolute top-2 right-2 rounded-full bg-teal-700 text-white px-2.5 py-0.5 text-[11px] font-bold">
                      نشط حالياً
                    </span>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col gap-3">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        autoFocus
                        type="text"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editingName.trim()) {
                            void renameById(proj.id, editingName).then(() => setEditingId(null));
                          } else if (e.key === 'Escape') {
                            setEditingId(null);
                          }
                        }}
                        className="flex-1 rounded-lg border border-teal-600 px-2.5 py-1.5 text-sm focus:outline-none"
                      />
                      <button
                        onClick={() => {
                          if (editingName.trim()) {
                            void renameById(proj.id, editingName).then(() => setEditingId(null));
                          }
                        }}
                        aria-label="حفظ الاسم"
                        className="p-1.5 rounded-lg bg-teal-700 text-white"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        aria-label="إلغاء"
                        className="p-1.5 rounded-lg bg-slate-100 text-slate-700"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div>
                      <h3 className="font-bold text-slate-900 truncate">{proj.name}</h3>
                      <div className="flex items-center gap-1 text-xs text-slate-500 mt-1">
                        <Clock className="w-3 h-3" />
                        <span>آخر تعديل: {new Date(proj.updatedAt).toLocaleString('ar-SA')}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        إصدار المخطط: v{proj.schemaVersion} • سجل الخطوات: {proj.history.length}
                      </div>
                    </div>
                  )}

                  {isDeleting ? (
                    <div className="mt-auto rounded-xl bg-red-50 border border-red-200 p-3 space-y-2">
                      <p className="text-xs font-semibold text-red-900">
                        هل تريد حذف هذا المشروع وكل نسخه نهائياً؟
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            void deleteById(proj.id).then(() => setConfirmDeleteId(null));
                          }}
                          className="rounded-lg bg-red-600 text-white px-3 py-1.5 text-xs font-bold"
                        >
                          نعم، احذف
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-auto pt-2 flex flex-wrap gap-1.5 border-t border-slate-100">
                      <button
                        onClick={() => void openProject(proj.id, 'editor')}
                        className="inline-flex items-center gap-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 px-2.5 py-1.5 text-xs font-bold"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>فتح</span>
                      </button>
                      <button
                        onClick={() => {
                          setEditingId(proj.id);
                          setEditingName(proj.name);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 text-xs font-semibold"
                        title="إعادة تسمية"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => void duplicateById(proj.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 text-xs font-semibold"
                        title="نسخ المشروع"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => void handleExport(proj.id, proj.name)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 text-xs font-semibold"
                        title="تصدير نسخة احتياطية"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(proj.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 px-2.5 py-1.5 text-xs font-semibold mr-auto"
                        title="حذف المشروع"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
