import { create } from 'zustand';
import type {
  AssetOrigin,
  ProjectAssetRecord,
  StudioModule,
  StudioProject,
  ToastMessage,
} from '../types/studio';
import {
  addAssetToProject,
  createProject,
  deleteProject,
  duplicateProject,
  getProject,
  listProjectAssets,
  listProjects,
  renameProject,
  saveProject,
} from '../db/projectService';
import { uid } from '../lib/units';
import { validateImageFile } from '../lib/imageUtils';
import { loadPreferences, savePreferences, type StudioPreferences } from '../lib/localPrefs';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface StudioStore {
  activeModule: StudioModule;
  projects: StudioProject[];
  activeProject: StudioProject | null;
  activeAssets: ProjectAssetRecord[];
  activeAssetId: string | null;
  loading: boolean;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  toasts: ToastMessage[];
  preferences: StudioPreferences;
  backendHealthy: boolean | null;

  init: () => Promise<void>;
  setModule: (mod: StudioModule) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  updatePreferences: (patch: Partial<StudioPreferences>) => void;
  checkBackendHealth: () => Promise<boolean>;

  refreshProjects: () => Promise<void>;
  openProject: (projectId: string, navigateTo?: StudioModule) => Promise<void>;
  createNewProject: (name?: string, navigateTo?: StudioModule) => Promise<StudioProject>;
  renameActiveOrById: (projectId: string, name: string) => Promise<void>;
  duplicateById: (projectId: string) => Promise<StudioProject>;
  deleteById: (projectId: string) => Promise<void>;
  persistActiveProject: (updater: (prev: StudioProject) => StudioProject) => Promise<void>;

  openImageFileIntoProject: (
    file: File,
    options?: { targetModule?: StudioModule; createNewIfMissing?: boolean }
  ) => Promise<ProjectAssetRecord | null>;
  saveBlobAsRevision: (params: {
    blob: Blob;
    name: string;
    origin: AssetOrigin;
    isOriginal?: boolean;
    parentAssetId?: string | null;
    providerId?: string;
    modelName?: string;
    notes?: string;
    module?: StudioModule;
    actionLabel?: string;
    width?: number;
    height?: number;
  }) => Promise<ProjectAssetRecord | null>;
  selectActiveAsset: (assetId: string) => Promise<void>;
}

export const useStudioStore = create<StudioStore>((set, get) => ({
  activeModule: 'home',
  projects: [],
  activeProject: null,
  activeAssets: [],
  activeAssetId: null,
  loading: true,
  saveStatus: 'idle',
  lastSavedAt: null,
  toasts: [],
  preferences: loadPreferences(),
  backendHealthy: null,

  init: async () => {
    set({ loading: true });
    try {
      const projects = await listProjects();
      const first = projects[0] ?? null;
      const assets = first ? await listProjectAssets(first.id) : [];
      set({
        projects,
        activeProject: first,
        activeAssets: assets,
        activeAssetId: first?.activeAssetId ?? assets[0]?.id ?? null,
        loading: false,
      });
    } catch {
      set({ loading: false });
      get().pushToast({
        type: 'error',
        title: 'تعذّر فتح قاعدة البيانات المحلية',
        description: 'تحقق من السماح بتخزين المتصفح (IndexedDB) ثم أعد تحميل الصفحة.',
      });
    }
    void get().checkBackendHealth();
  },

  setModule: (mod) => set({ activeModule: mod }),

  pushToast: (toast) => {
    const id = uid('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...toast, id }] }));
    setTimeout(() => get().dismissToast(id), 6000);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  updatePreferences: (patch) => {
    const next = savePreferences(patch);
    set({ preferences: next });
  },

  checkBackendHealth: async () => {
    try {
      const resp = await fetch('/api/health', { cache: 'no-store' });
      const ok = resp.ok;
      set({ backendHealthy: ok });
      return ok;
    } catch {
      set({ backendHealthy: false });
      return false;
    }
  },

  refreshProjects: async () => {
    const projects = await listProjects();
    set({ projects });
  },

  openProject: async (projectId, navigateTo) => {
    const project = await getProject(projectId);
    if (!project) {
      get().pushToast({ type: 'error', title: 'المشروع غير موجود' });
      return;
    }
    const assets = await listProjectAssets(projectId);
    set({
      activeProject: project,
      activeAssets: assets,
      activeAssetId: project.activeAssetId ?? assets[0]?.id ?? null,
      ...(navigateTo ? { activeModule: navigateTo } : {}),
    });
  },

  createNewProject: async (name, navigateTo) => {
    const project = await createProject(name);
    const projects = await listProjects();
    set({
      projects,
      activeProject: project,
      activeAssets: [],
      activeAssetId: null,
      saveStatus: 'saved',
      lastSavedAt: project.updatedAt,
      ...(navigateTo ? { activeModule: navigateTo } : {}),
    });
    return project;
  },

  renameActiveOrById: async (projectId, name) => {
    const updated = await renameProject(projectId, name);
    const projects = await listProjects();
    set((s) => ({
      projects,
      activeProject: s.activeProject?.id === projectId ? updated : s.activeProject,
    }));
  },

  duplicateById: async (projectId) => {
    const cloned = await duplicateProject(projectId);
    const projects = await listProjects();
    set({ projects });
    get().pushToast({ type: 'success', title: `تم نسخ المشروع: ${cloned.name}` });
    return cloned;
  },

  deleteById: async (projectId) => {
    await deleteProject(projectId);
    const projects = await listProjects();
    const current = get().activeProject;
    if (current?.id === projectId) {
      const next = projects[0] ?? null;
      const assets = next ? await listProjectAssets(next.id) : [];
      set({
        projects,
        activeProject: next,
        activeAssets: assets,
        activeAssetId: next?.activeAssetId ?? assets[0]?.id ?? null,
      });
    } else {
      set({ projects });
    }
    get().pushToast({ type: 'info', title: 'تم حذف المشروع' });
  },

  persistActiveProject: async (updater) => {
    const current = get().activeProject;
    if (!current) return;
    set({ saveStatus: 'saving' });
    try {
      const next = updater(current);
      const saved = await saveProject(next);
      const projects = await listProjects();
      set({
        activeProject: saved,
        projects,
        saveStatus: 'saved',
        lastSavedAt: saved.updatedAt,
      });
    } catch {
      set({ saveStatus: 'error' });
      get().pushToast({
        type: 'error',
        title: 'فشل الحفظ التلقائي',
        description: 'تحقق من مساحة التخزين المتاحة في المتصفح.',
      });
    }
  },

  openImageFileIntoProject: async (file, options) => {
    const validation = validateImageFile(file);
    if (!validation.ok) {
      get().pushToast({ type: 'error', title: 'ملف غير مدعوم', description: validation.error });
      return null;
    }
    if (validation.warning) {
      get().pushToast({ type: 'warning', title: 'تنبيه حجم الملف', description: validation.warning });
    }

    let project = get().activeProject;
    if (!project || options?.createNewIfMissing) {
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'مشروع صورة';
      project = await get().createNewProject(baseName);
    }

    try {
      const { asset, project: updated } = await addAssetToProject({
        projectId: project.id,
        name: file.name,
        blob: file,
        origin: 'upload',
        isOriginal: true,
        module: options?.targetModule ?? get().activeModule,
        actionLabel: `فتح الصورة الأصلية "${file.name}"`,
        setActive: true,
      });
      const assets = await listProjectAssets(updated.id);
      const projects = await listProjects();
      const fullRecord = assets.find((a) => a.id === asset.id) ?? null;
      set({
        projects,
        activeProject: updated,
        activeAssets: assets,
        activeAssetId: asset.id,
        saveStatus: 'saved',
        lastSavedAt: updated.updatedAt,
        ...(options?.targetModule ? { activeModule: options.targetModule } : {}),
      });
      get().pushToast({
        type: 'success',
        title: 'تم حفظ الأصل داخل المشروع',
        description: `${asset.name} (${asset.width}×${asset.height} بكسل)`,
      });
      return fullRecord;
    } catch (err) {
      get().pushToast({
        type: 'error',
        title: 'تعذّر فتح الصورة',
        description: err instanceof Error ? err.message : 'تحقق من سلامة الملف.',
      });
      return null;
    }
  },

  saveBlobAsRevision: async (params) => {
    let project = get().activeProject;
    if (!project) {
      project = await get().createNewProject(params.name.replace(/\.[^.]+$/, '') || 'مشروع جديد');
    }
    try {
      const { asset, project: updated } = await addAssetToProject({
        projectId: project.id,
        name: params.name,
        blob: params.blob,
        origin: params.origin,
        isOriginal: params.isOriginal ?? false,
        parentAssetId: params.parentAssetId ?? get().activeAssetId,
        providerId: params.providerId,
        modelName: params.modelName,
        notes: params.notes,
        module: params.module,
        actionLabel: params.actionLabel,
        width: params.width,
        height: params.height,
        setActive: true,
      });
      const assets = await listProjectAssets(updated.id);
      const projects = await listProjects();
      const fullRecord = assets.find((a) => a.id === asset.id) ?? null;
      set({
        projects,
        activeProject: updated,
        activeAssets: assets,
        activeAssetId: asset.id,
        saveStatus: 'saved',
        lastSavedAt: updated.updatedAt,
      });
      return fullRecord;
    } catch (err) {
      get().pushToast({
        type: 'error',
        title: 'تعذّر حفظ النسخة الجديدة',
        description: err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ.',
      });
      return null;
    }
  },

  selectActiveAsset: async (assetId) => {
    const project = get().activeProject;
    set({ activeAssetId: assetId });
    if (project) {
      await get().persistActiveProject((prev) => ({ ...prev, activeAssetId: assetId }));
    }
  },
}));
