import { db, CURRENT_SCHEMA_VERSION } from './database';
import {
  ProjectBackupSchema,
  type AssetOrigin,
  type ProjectAssetMeta,
  type ProjectAssetRecord,
  type StudioModule,
  type StudioProject,
} from '../types/studio';
import { uid } from '../lib/units';
import {
  base64ToBlob,
  blobToBase64,
  createThumbnailDataUrl,
  getBlobImageInfo,
} from '../lib/imageUtils';

export function createDefaultProject(name = 'مشروع جديد'): StudioProject {
  const now = new Date().toISOString();
  return {
    id: uid('proj'),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    name,
    description: '',
    createdAt: now,
    updatedAt: now,
    activeAssetId: null,
    originalAssetId: null,
    thumbnailDataUrl: null,
    editor: {
      canvasWidth: 1080,
      canvasHeight: 1080,
      backgroundColor: '#ffffff',
      bleedMm: 3,
      safeMarginMm: 5,
      showGuides: true,
      dpiRef: 300,
      backgroundAssetId: null,
      layers: [],
    },
    printSettings: {
      widthMm: 210,
      heightMm: 297,
      unit: 'mm',
      bleedMm: 3,
      maintainAspect: true,
      preferredFormat: 'pdf',
      jpgQuality: 0.92,
    },
    nesting: {
      mode: 'roll',
      materialWidthMm: 1000,
      materialHeightMm: 1000,
      marginTopMm: 10,
      marginRightMm: 10,
      marginBottomMm: 10,
      marginLeftMm: 10,
      gapMm: 5,
      unit: 'cm',
      designs: [
        {
          id: uid('des'),
          name: 'ملصق 10×10',
          widthMm: 100,
          heightMm: 100,
          quantity: 6,
          allowRotate: true,
          color: '#0d9488',
        },
        {
          id: uid('des'),
          name: 'بوستر 30×40',
          widthMm: 300,
          heightMm: 400,
          quantity: 2,
          allowRotate: true,
          color: '#2563eb',
        },
      ],
      noGoZones: [],
    },
    history: [
      {
        id: uid('hist'),
        timestamp: now,
        module: 'projects',
        action: 'إنشاء المشروع',
      },
    ],
  };
}

export async function listProjects(): Promise<StudioProject[]> {
  return db.projects.orderBy('updatedAt').reverse().toArray();
}

export async function getProject(projectId: string): Promise<StudioProject | undefined> {
  return db.projects.get(projectId);
}

export async function saveProject(project: StudioProject): Promise<StudioProject> {
  const updated: StudioProject = {
    ...project,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };
  await db.projects.put(updated);
  return updated;
}

export async function createProject(name?: string): Promise<StudioProject> {
  const project = createDefaultProject(name);
  await db.projects.add(project);
  return project;
}

export async function renameProject(projectId: string, newName: string): Promise<StudioProject> {
  const existing = await db.projects.get(projectId);
  if (!existing) throw new Error('المشروع غير موجود.');
  const trimmed = newName.trim();
  if (!trimmed) throw new Error('اسم المشروع لا يمكن أن يكون فارغاً.');
  return saveProject({
    ...existing,
    name: trimmed,
    history: appendHistory(existing.history, 'projects', `إعادة تسمية إلى "${trimmed}"`),
  });
}

export async function duplicateProject(projectId: string): Promise<StudioProject> {
  const existing = await db.projects.get(projectId);
  if (!existing) throw new Error('المشروع غير موجود.');
  const assets = await db.assets.where('projectId').equals(projectId).toArray();
  const newProjectId = uid('proj');
  const now = new Date().toISOString();
  const idMap = new Map<string, string>();

  const clonedAssets: ProjectAssetRecord[] = assets.map((asset) => {
    const newId = uid('asset');
    idMap.set(asset.id, newId);
    return {
      ...asset,
      id: newId,
      projectId: newProjectId,
      parentAssetId: asset.parentAssetId ? (idMap.get(asset.parentAssetId) ?? null) : null,
      createdAt: now,
    };
  });

  const clonedProject: StudioProject = {
    ...structuredClone(existing),
    id: newProjectId,
    name: `${existing.name} (نسخة)`,
    createdAt: now,
    updatedAt: now,
    activeAssetId: existing.activeAssetId ? (idMap.get(existing.activeAssetId) ?? null) : null,
    originalAssetId: existing.originalAssetId ? (idMap.get(existing.originalAssetId) ?? null) : null,
    editor: {
      ...structuredClone(existing.editor),
      backgroundAssetId: existing.editor.backgroundAssetId
        ? (idMap.get(existing.editor.backgroundAssetId) ?? null)
        : null,
      layers: existing.editor.layers.map((layer) =>
        layer.type === 'image'
          ? { ...layer, assetId: idMap.get(layer.assetId) ?? layer.assetId }
          : layer
      ),
    },
    history: appendHistory(existing.history, 'projects', 'نسخ المشروع'),
  };

  await db.transaction('rw', db.projects, db.assets, async () => {
    await db.projects.add(clonedProject);
    if (clonedAssets.length > 0) {
      await db.assets.bulkAdd(clonedAssets);
    }
  });
  return clonedProject;
}

export async function deleteProject(projectId: string): Promise<void> {
  await db.transaction('rw', db.projects, db.assets, async () => {
    await db.assets.where('projectId').equals(projectId).delete();
    await db.projects.delete(projectId);
  });
}

export async function listProjectAssets(projectId: string): Promise<ProjectAssetRecord[]> {
  return db.assets.where('projectId').equals(projectId).reverse().sortBy('createdAt');
}

export async function getAsset(assetId: string): Promise<ProjectAssetRecord | undefined> {
  return db.assets.get(assetId);
}

export async function addAssetToProject(params: {
  projectId: string;
  name: string;
  blob: Blob;
  origin: AssetOrigin;
  isOriginal: boolean;
  parentAssetId?: string | null;
  providerId?: string;
  modelName?: string;
  notes?: string;
  setActive?: boolean;
  module?: StudioModule;
  actionLabel?: string;
  width?: number;
  height?: number;
}): Promise<{ asset: ProjectAssetMeta; project: StudioProject }> {
  const project = await db.projects.get(params.projectId);
  if (!project) throw new Error('المشروع غير موجود.');

  let width = params.width ?? 0;
  let height = params.height ?? 0;
  if (width <= 0 || height <= 0) {
    const info = await getBlobImageInfo(params.blob);
    width = info.width;
    height = info.height;
  }

  let thumbnailDataUrl: string | null = project.thumbnailDataUrl;
  try {
    thumbnailDataUrl = await createThumbnailDataUrl(params.blob, 360);
  } catch {
    // Keep existing thumbnail if generation fails (e.g. non-browser test env)
  }

  const now = new Date().toISOString();
  const assetRecord: ProjectAssetRecord = {
    id: uid('asset'),
    projectId: params.projectId,
    name: params.name,
    mimeType: params.blob.type || 'image/png',
    width,
    height,
    sizeBytes: params.blob.size,
    origin: params.origin,
    isOriginal: params.isOriginal,
    parentAssetId: params.parentAssetId ?? null,
    providerId: params.providerId,
    modelName: params.modelName,
    notes: params.notes,
    createdAt: now,
    blob: params.blob,
  };

  await db.assets.add(assetRecord);

  const shouldSetActive = params.setActive !== false;
  const nextProject: StudioProject = {
    ...project,
    originalAssetId: project.originalAssetId ?? (params.isOriginal ? assetRecord.id : null),
    activeAssetId: shouldSetActive ? assetRecord.id : project.activeAssetId,
    thumbnailDataUrl: shouldSetActive && thumbnailDataUrl ? thumbnailDataUrl : project.thumbnailDataUrl,
    history: appendHistory(
      project.history,
      params.module ?? 'projects',
      params.actionLabel ?? `إضافة صورة "${params.name}" (${width}×${height})`
    ),
  };

  const saved = await saveProject(nextProject);
  const meta: ProjectAssetMeta = {
    id: assetRecord.id,
    projectId: assetRecord.projectId,
    name: assetRecord.name,
    mimeType: assetRecord.mimeType,
    width: assetRecord.width,
    height: assetRecord.height,
    sizeBytes: assetRecord.sizeBytes,
    origin: assetRecord.origin,
    isOriginal: assetRecord.isOriginal,
    parentAssetId: assetRecord.parentAssetId,
    providerId: assetRecord.providerId,
    modelName: assetRecord.modelName,
    notes: assetRecord.notes,
    createdAt: assetRecord.createdAt,
  };
  return { asset: meta, project: saved };
}

export async function exportProjectBackup(projectId: string): Promise<Blob> {
  const project = await db.projects.get(projectId);
  if (!project) throw new Error('المشروع غير موجود.');
  const assets = await db.assets.where('projectId').equals(projectId).toArray();

  const encodedAssets = await Promise.all(
    assets.map(async (a) => ({
      id: a.id,
      name: a.name,
      mimeType: a.mimeType,
      width: a.width,
      height: a.height,
      sizeBytes: a.sizeBytes,
      origin: a.origin,
      isOriginal: a.isOriginal,
      parentAssetId: a.parentAssetId,
      providerId: a.providerId,
      modelName: a.modelName,
      notes: a.notes,
      createdAt: a.createdAt,
      dataBase64: await blobToBase64(a.blob),
    }))
  );

  const backupPayload = {
    format: 'ai-print-studio-backup' as const,
    backupVersion: 1,
    exportedAt: new Date().toISOString(),
    containsSecrets: false as const,
    project,
    assets: encodedAssets,
  };

  return new Blob([JSON.stringify(backupPayload)], { type: 'application/json' });
}

export async function parseProjectBackup(file: File): Promise<ReturnType<typeof ProjectBackupSchema.parse>> {
  const text = await file.text();
  const raw = JSON.parse(text);
  return ProjectBackupSchema.parse(raw);
}

export async function importProjectBackup(
  parsed: ReturnType<typeof ProjectBackupSchema.parse>,
  mode: 'new-copy' | 'overwrite'
): Promise<StudioProject> {
  const existing = await db.projects.get(parsed.project.id);
  const targetProjectId = mode === 'overwrite' && existing ? parsed.project.id : uid('proj');
  const now = new Date().toISOString();
  const idMap = new Map<string, string>();

  const assetRecords: ProjectAssetRecord[] = parsed.assets.map((a) => {
    const newId = mode === 'overwrite' ? a.id : uid('asset');
    idMap.set(a.id, newId);
    const blob = base64ToBlob(a.dataBase64, a.mimeType);
    return {
      id: newId,
      projectId: targetProjectId,
      name: a.name,
      mimeType: a.mimeType,
      width: a.width,
      height: a.height,
      sizeBytes: blob.size,
      origin: a.origin,
      isOriginal: a.isOriginal,
      parentAssetId: a.parentAssetId ? (idMap.get(a.parentAssetId) ?? null) : null,
      providerId: a.providerId,
      modelName: a.modelName,
      notes: a.notes,
      createdAt: a.createdAt,
      blob,
    };
  });

  const importedProject: StudioProject = {
    ...(parsed.project as StudioProject),
    id: targetProjectId,
    name:
      mode === 'new-copy' && existing
        ? `${parsed.project.name} (مستورد)`
        : parsed.project.name,
    updatedAt: now,
    activeAssetId: parsed.project.activeAssetId
      ? (idMap.get(parsed.project.activeAssetId) ?? parsed.project.activeAssetId)
      : null,
    originalAssetId: parsed.project.originalAssetId
      ? (idMap.get(parsed.project.originalAssetId) ?? parsed.project.originalAssetId)
      : null,
    history: appendHistory(
      parsed.project.history as StudioProject['history'],
      'projects',
      mode === 'overwrite' ? 'استعادة نسخة احتياطية (استبدال)' : 'استيراد نسخة احتياطية'
    ),
  };

  await db.transaction('rw', db.projects, db.assets, async () => {
    if (mode === 'overwrite' && existing) {
      await db.assets.where('projectId').equals(targetProjectId).delete();
    }
    await db.projects.put(importedProject);
    if (assetRecords.length > 0) {
      await db.assets.bulkPut(assetRecords);
    }
  });

  return importedProject;
}

export function appendHistory(
  history: StudioProject['history'],
  module: StudioModule,
  action: string
): StudioProject['history'] {
  const next = [
    ...history,
    { id: uid('hist'), timestamp: new Date().toISOString(), module, action },
  ];
  return next.slice(-50);
}
