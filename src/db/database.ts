import Dexie, { type Table } from 'dexie';
import type { ProjectAssetRecord, StudioProject } from '../types/studio';

export const CURRENT_SCHEMA_VERSION = 1;

export class StudioDatabase extends Dexie {
  projects!: Table<StudioProject, string>;
  assets!: Table<ProjectAssetRecord, string>;

  constructor(name = 'AIPrintStudioDB') {
    super(name);
    this.version(1).stores({
      projects: 'id, updatedAt, createdAt, name',
      assets: 'id, projectId, createdAt, origin, isOriginal',
    });
  }
}

export const db = new StudioDatabase();
