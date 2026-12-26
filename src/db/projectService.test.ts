// @vitest-environment node
import { describe, expect, it, beforeEach } from 'vitest';
import { db } from './database';
import {
  addAssetToProject,
  createProject,
  deleteProject,
  duplicateProject,
  exportProjectBackup,
  getProject,
  importProjectBackup,
  listProjectAssets,
  listProjects,
  renameProject,
} from './projectService';
import { ProjectBackupSchema } from '../types/studio';

describe('Projects & IndexedDB Persistence', () => {
  beforeEach(async () => {
    await db.projects.clear();
    await db.assets.clear();
  });

  it('creates, renames, preserves original, duplicates, exports/imports backup, and deletes safely', async () => {
    const proj = await createProject('اختبار طباعة عربي');
    const fakePng = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
      type: 'image/png',
    });

    const { asset: orig } = await addAssetToProject({
      projectId: proj.id,
      name: 'ملصق-أصلي.png',
      blob: fakePng,
      origin: 'upload',
      isOriginal: true,
      width: 500,
      height: 500,
    });

    await addAssetToProject({
      projectId: proj.id,
      name: 'ملصق-2x.png',
      blob: fakePng,
      origin: 'upscaled',
      isOriginal: false,
      parentAssetId: orig.id,
      width: 1000,
      height: 1000,
    });

    const renamed = await renameProject(proj.id, 'لوحة متجر اليمامة');
    expect(renamed.name).toBe('لوحة متجر اليمامة');
    const assetsAfter = await listProjectAssets(proj.id);
    expect(assetsAfter).toHaveLength(2);
    expect(assetsAfter.some((a) => a.isOriginal)).toBe(true);

    const copy = await duplicateProject(proj.id);
    expect(copy.id).not.toBe(proj.id);
    expect((await listProjectAssets(copy.id)).length).toBe(2);

    const backupBlob = await exportProjectBackup(proj.id);
    const parsed = ProjectBackupSchema.parse(JSON.parse(await backupBlob.text()));
    expect(parsed.containsSecrets).toBe(false);
    expect(parsed.assets).toHaveLength(2);

    await deleteProject(proj.id);
    expect(await getProject(proj.id)).toBeUndefined();

    const restored = await importProjectBackup(parsed, 'new-copy');
    expect(restored.name).toBe('لوحة متجر اليمامة');
    expect((await listProjectAssets(restored.id)).length).toBe(2);
    expect((await listProjects()).length).toBe(2);
  });
});
