import { z } from 'zod';

export type StudioModule =
  | 'home'
  | 'generation'
  | 'upscaling'
  | 'editor'
  | 'print'
  | 'nesting'
  | 'background-removal'
  | 'projects'
  | 'resource-library'
  | 'providers'
  | 'device-setup';

export type LengthUnit = 'mm' | 'cm' | 'm';
export type DisplayLengthUnit = LengthUnit | 'px';

export type AssetOrigin = 'upload' | 'generated' | 'upscaled' | 'edited' | 'mock-test';

export interface ProjectAssetMeta {
  id: string;
  projectId: string;
  name: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  origin: AssetOrigin;
  isOriginal: boolean;
  parentAssetId: string | null;
  providerId?: string;
  modelName?: string;
  notes?: string;
  createdAt: string;
}

export interface ProjectAssetRecord extends ProjectAssetMeta {
  blob: Blob;
  thumbnailBlob?: Blob;
}

export type TextAlignOption = 'right' | 'center' | 'left';
export type TextDirectionOption = 'rtl' | 'ltr';

export interface BaseEditorLayer {
  id: string;
  name: string;
  x: number;
  y: number;
  rotation: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  scaleX: number;
  scaleY: number;
}

export interface TextEditorLayer extends BaseEditorLayer {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  fill: string;
  align: TextAlignOption;
  direction: TextDirectionOption;
  width: number;
  lineHeight: number;
  letterSpacing: number;
  stroke: string;
  strokeWidth: number;
  shadowEnabled: boolean;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  backgroundEnabled: boolean;
  backgroundColor: string;
  backgroundPadding: number;
  backgroundRadius: number;
}

export interface ImageEditorLayer extends BaseEditorLayer {
  type: 'image';
  assetId: string;
  width: number;
  height: number;
}

export interface RectEditorLayer extends BaseEditorLayer {
  type: 'rect';
  width: number;
  height: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
}

export type EditorLayer = TextEditorLayer | ImageEditorLayer | RectEditorLayer;

export interface EditorDocumentState {
  canvasWidth: number;
  canvasHeight: number;
  backgroundColor: string;
  bleedMm: number;
  safeMarginMm: number;
  showGuides: boolean;
  dpiRef: number;
  backgroundAssetId: string | null;
  layers: EditorLayer[];
}

export interface PrintSettingsState {
  widthMm: number;
  heightMm: number;
  unit: LengthUnit;
  bleedMm: number;
  maintainAspect: boolean;
  preferredFormat: 'pdf' | 'png' | 'jpg';
  jpgQuality: number;
}

export interface NestingDesignDraft {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  quantity: number;
  allowRotate: boolean;
  color: string;
  assetId?: string | null;
}

export interface NestingStateDraft {
  mode: 'roll' | 'sheet';
  materialWidthMm: number;
  materialHeightMm: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  gapMm: number;
  unit: LengthUnit;
  designs: NestingDesignDraft[];
  noGoZones: Array<{
    id: string;
    label: string;
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
  }>;
}

export interface ProjectHistoryEntry {
  id: string;
  timestamp: string;
  module: StudioModule;
  action: string;
}

export interface StudioProject {
  id: string;
  schemaVersion: number;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  activeAssetId: string | null;
  originalAssetId: string | null;
  thumbnailDataUrl: string | null;
  editor: EditorDocumentState;
  printSettings: PrintSettingsState;
  nesting: NestingStateDraft;
  history: ProjectHistoryEntry[];
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}

export const StudioProjectSchema = z.object({
  id: z.string().min(1),
  schemaVersion: z.number().int().min(1),
  name: z.string().min(1).max(200),
  description: z.string().max(1000).default(''),
  createdAt: z.string(),
  updatedAt: z.string(),
  activeAssetId: z.string().nullable(),
  originalAssetId: z.string().nullable(),
  thumbnailDataUrl: z.string().nullable().default(null),
  editor: z.object({
    canvasWidth: z.number().positive(),
    canvasHeight: z.number().positive(),
    backgroundColor: z.string(),
    bleedMm: z.number().min(0),
    safeMarginMm: z.number().min(0),
    showGuides: z.boolean(),
    dpiRef: z.number().positive(),
    backgroundAssetId: z.string().nullable(),
    layers: z.array(z.record(z.any())).default([]),
  }),
  printSettings: z.object({
    widthMm: z.number().positive(),
    heightMm: z.number().positive(),
    unit: z.enum(['mm', 'cm', 'm']),
    bleedMm: z.number().min(0),
    maintainAspect: z.boolean(),
    preferredFormat: z.enum(['pdf', 'png', 'jpg']),
    jpgQuality: z.number().min(0.1).max(1),
  }),
  nesting: z.object({
    mode: z.enum(['roll', 'sheet']),
    materialWidthMm: z.number().positive(),
    materialHeightMm: z.number().positive(),
    marginTopMm: z.number().min(0),
    marginRightMm: z.number().min(0),
    marginBottomMm: z.number().min(0),
    marginLeftMm: z.number().min(0),
    gapMm: z.number().min(0),
    unit: z.enum(['mm', 'cm', 'm']),
    designs: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        widthMm: z.number().positive(),
        heightMm: z.number().positive(),
        quantity: z.number().int().positive(),
        allowRotate: z.boolean(),
        color: z.string(),
        assetId: z.string().nullable().optional(),
      })
    ),
    noGoZones: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        xMm: z.number().min(0),
        yMm: z.number().min(0),
        widthMm: z.number().positive(),
        heightMm: z.number().positive(),
      })
    ).default([]),
  }),
  history: z.array(
    z.object({
      id: z.string(),
      timestamp: z.string(),
      module: z.string(),
      action: z.string(),
    })
  ).default([]),
});

export const ProjectBackupSchema = z.object({
  format: z.literal('ai-print-studio-backup'),
  backupVersion: z.number().int().min(1),
  exportedAt: z.string(),
  containsSecrets: z.literal(false),
  project: StudioProjectSchema,
  assets: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      mimeType: z.string(),
      width: z.number().positive(),
      height: z.number().positive(),
      sizeBytes: z.number().nonnegative(),
      origin: z.enum(['upload', 'generated', 'upscaled', 'edited', 'mock-test']),
      isOriginal: z.boolean(),
      parentAssetId: z.string().nullable(),
      providerId: z.string().optional(),
      modelName: z.string().optional(),
      notes: z.string().optional(),
      createdAt: z.string(),
      dataBase64: z.string(),
    })
  ),
});
