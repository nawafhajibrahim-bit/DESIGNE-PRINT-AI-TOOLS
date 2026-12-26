import type { LengthUnit } from '../../types/studio';

export interface NestingNoGoZone {
  id: string;
  label: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface NestingDesignInput {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  quantity: number;
  allowRotate: boolean;
  color: string;
  assetId?: string | null;
}

export interface NestingInput {
  mode: 'roll' | 'sheet';
  materialWidthMm: number;
  materialHeightMm: number; // Used in sheet mode; in roll mode ignored for height (auto length)
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  gapMm: number;
  unit: LengthUnit;
  designs: NestingDesignInput[];
  noGoZones?: NestingNoGoZone[];
  printDirectionNote?: string;
}

export interface PlacedPiece {
  instanceId: string;
  designId: string;
  name: string;
  color: string;
  sheetIndex: number;
  // Exact physical coords in mm (converted from integer 0.1mm units)
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  originalWidthMm: number;
  originalHeightMm: number;
  rotated: boolean;
  allowRotate: boolean;
  // Exact fixed-point integer coords (1 unit = 0.1 mm)
  fx: number;
  fy: number;
  fw: number;
  fh: number;
}

export interface UnplacedPiece {
  instanceId: string;
  designId: string;
  name: string;
  widthMm: number;
  heightMm: number;
  allowRotate: boolean;
  reason: string;
}

export interface SheetSummary {
  sheetIndex: number;
  widthMm: number;
  heightMm: number; // For roll: used length including top & bottom margins
  piecesCount: number;
  usedAreaMm2: number;
  materialAreaMm2: number;
  utilizationPct: number;
}

export type PackingAlgorithmId =
  | 'maxrects-bssf'
  | 'maxrects-baf'
  | 'maxrects-bl'
  | 'skyline-bl'
  | 'guillotine-bssf';

export type SortOrderId = 'area-desc' | 'maxside-desc' | 'height-desc' | 'perimeter-desc';

export interface NestingValidationIssue {
  type: 'overlap' | 'out-of-bounds' | 'margin-violation' | 'nogo-overlap' | 'rotation-forbidden' | 'count-mismatch';
  message: string;
  pieceIds: string[];
}

export interface NestingResult {
  mode: 'roll' | 'sheet';
  algorithmUsed: PackingAlgorithmId;
  sortOrderUsed: SortOrderId;
  triedCandidates: number;
  materialWidthMm: number;
  rollLengthMm: number; // For sheet mode: total height of one sheet
  sheetCount: number;
  sheets: SheetSummary[];
  placed: PlacedPiece[];
  unplaced: UnplacedPiece[];
  requiredCount: number;
  placedCount: number;
  unplacedCount: number;
  rotatedCount: number;
  totalPiecesAreaMm2: number;
  totalMaterialAreaMm2: number;
  utilizationPct: number;
  wasteAreaMm2: number;
  warnings: string[];
  validationIssues: NestingValidationIssue[];
  isValid: boolean;
  isApproximate: true;
  inputSnapshot: NestingInput;
}
