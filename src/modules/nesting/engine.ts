import { fixedToMm, mmToFixed, roundClean } from '../../lib/units';
import type {
  NestingInput,
  NestingResult,
  NestingValidationIssue,
  PackingAlgorithmId,
  PlacedPiece,
  SheetSummary,
  SortOrderId,
  UnplacedPiece,
} from './types';

interface FixedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PieceItem {
  instanceId: string;
  designId: string;
  name: string;
  color: string;
  fw: number;
  fh: number;
  originalWidthMm: number;
  originalHeightMm: number;
  allowRotate: boolean;
}

interface CandidatePlacement {
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
  score1: number;
  score2: number;
}

function rectsOverlap(a: FixedRect, b: FixedRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function rectContains(outer: FixedRect, inner: FixedRect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

function pruneContainedRects(list: FixedRect[]): FixedRect[] {
  const result: FixedRect[] = [];
  for (let i = 0; i < list.length; i++) {
    let contained = false;
    for (let j = 0; j < list.length; j++) {
      if (i !== j && rectContains(list[j], list[i])) {
        // Tie-break identical rects by index so one survives
        if (
          list[j].x === list[i].x &&
          list[j].y === list[i].y &&
          list[j].w === list[i].w &&
          list[j].h === list[i].h &&
          j > i
        ) {
          continue;
        }
        contained = true;
        break;
      }
    }
    if (!contained) result.push(list[i]);
  }
  return result;
}

function splitFreeRects(freeRects: FixedRect[], used: FixedRect): FixedRect[] {
  const next: FixedRect[] = [];
  for (const free of freeRects) {
    if (!rectsOverlap(free, used)) {
      next.push(free);
      continue;
    }
    // Left
    if (used.x > free.x) {
      next.push({ x: free.x, y: free.y, w: used.x - free.x, h: free.h });
    }
    // Right
    if (used.x + used.w < free.x + free.w) {
      next.push({
        x: used.x + used.w,
        y: free.y,
        w: free.x + free.w - (used.x + used.w),
        h: free.h,
      });
    }
    // Top
    if (used.y > free.y) {
      next.push({ x: free.x, y: free.y, w: free.w, h: used.y - free.y });
    }
    // Bottom
    if (used.y + used.h < free.y + free.h) {
      next.push({
        x: free.x,
        y: used.y + used.h,
        w: free.w,
        h: free.y + free.h - (used.y + used.h),
      });
    }
  }
  return pruneContainedRects(next);
}

class MaxRectsBin {
  freeRects: FixedRect[];
  private heuristic: 'bssf' | 'baf' | 'bl';
  private gap: number;
  private binW: number;
  private binH: number;

  constructor(
    binW: number,
    binH: number,
    gap: number,
    heuristic: 'bssf' | 'baf' | 'bl',
    noGoZones: FixedRect[]
  ) {
    this.binW = binW;
    this.binH = binH;
    this.gap = gap;
    this.heuristic = heuristic;
    this.freeRects = [{ x: 0, y: 0, w: binW, h: binH }];
    for (const zone of noGoZones) {
      // Reserve no-go zone strictly without extra gap unless touching
      this.freeRects = splitFreeRects(this.freeRects, zone);
    }
  }

  private getEffectiveDims(pw: number, ph: number, x: number, y: number): { ew: number; eh: number } {
    // Only add gap where another piece could follow inside the bin boundary
    const ew = x + pw < this.binW ? Math.min(pw + this.gap, this.binW - x) : pw;
    const eh = y + ph < this.binH ? Math.min(ph + this.gap, this.binH - y) : ph;
    return { ew, eh };
  }

  findBest(item: PieceItem): CandidatePlacement | null {
    let best: CandidatePlacement | null = null;
    const orientations: Array<{ w: number; h: number; rotated: boolean }> = [
      { w: item.fw, h: item.fh, rotated: false },
    ];
    if (item.allowRotate && item.fw !== item.fh) {
      orientations.push({ w: item.fh, h: item.fw, rotated: true });
    }

    for (const rect of this.freeRects) {
      for (const ori of orientations) {
        if (ori.w > rect.w || ori.h > rect.h) continue;
        let score1 = 0;
        let score2 = 0;
        if (this.heuristic === 'bssf') {
          const leftoverH = Math.abs(rect.w - ori.w);
          const leftoverV = Math.abs(rect.h - ori.h);
          score1 = Math.min(leftoverH, leftoverV);
          score2 = Math.max(leftoverH, leftoverV);
        } else if (this.heuristic === 'baf') {
          score1 = rect.w * rect.h - ori.w * ori.h;
          score2 = Math.min(Math.abs(rect.w - ori.w), Math.abs(rect.h - ori.h));
        } else {
          score1 = rect.y;
          score2 = rect.x;
        }
        if (
          !best ||
          score1 < best.score1 ||
          (score1 === best.score1 && score2 < best.score2) ||
          (score1 === best.score1 && score2 === best.score2 && rect.y < best.y) ||
          (score1 === best.score1 && score2 === best.score2 && rect.y === best.y && rect.x < best.x)
        ) {
          best = { x: rect.x, y: rect.y, w: ori.w, h: ori.h, rotated: ori.rotated, score1, score2 };
        }
      }
    }
    return best;
  }

  place(candidate: CandidatePlacement): void {
    const { ew, eh } = this.getEffectiveDims(candidate.w, candidate.h, candidate.x, candidate.y);
    this.freeRects = splitFreeRects(this.freeRects, {
      x: candidate.x,
      y: candidate.y,
      w: ew,
      h: eh,
    });
  }
}

class SkylineBin {
  private nodes: Array<{ x: number; y: number; w: number }>;
  private binW: number;
  private binH: number;
  private gap: number;
  private placed: FixedRect[];
  private noGoZones: FixedRect[];

  constructor(binW: number, binH: number, gap: number, noGoZones: FixedRect[]) {
    this.binW = binW;
    this.binH = binH;
    this.gap = gap;
    this.nodes = [{ x: 0, y: 0, w: binW }];
    this.placed = [];
    this.noGoZones = noGoZones;
  }

  private fitsAt(x: number, y: number, w: number, h: number): boolean {
    if (x < 0 || y < 0 || x + w > this.binW || y + h > this.binH) return false;
    const candidate: FixedRect = { x, y, w, h };
    for (const z of this.noGoZones) {
      if (rectsOverlap(candidate, z)) return false;
    }
    // Check overlap with placed items including gap
    for (const p of this.placed) {
      const padded: FixedRect = {
        x: p.x - this.gap,
        y: p.y - this.gap,
        w: p.w + this.gap * 2,
        h: p.h + this.gap * 2,
      };
      if (rectsOverlap(candidate, padded)) return false;
    }
    return true;
  }

  private findY(nodeIndex: number, width: number): number | null {
    const x = this.nodes[nodeIndex].x;
    if (x + width > this.binW) return null;
    let remaining = width;
    let i = nodeIndex;
    let y = this.nodes[i].y;
    while (remaining > 0) {
      if (i >= this.nodes.length) return null;
      y = Math.max(y, this.nodes[i].y);
      remaining -= this.nodes[i].w;
      i++;
    }
    return y;
  }

  findBest(item: PieceItem): (CandidatePlacement & { nodeIndex: number }) | null {
    const orientations: Array<{ w: number; h: number; rotated: boolean }> = [
      { w: item.fw, h: item.fh, rotated: false },
    ];
    if (item.allowRotate && item.fw !== item.fh) {
      orientations.push({ w: item.fh, h: item.fw, rotated: true });
    }

    let best: (CandidatePlacement & { nodeIndex: number }) | null = null;
    for (let i = 0; i < this.nodes.length; i++) {
      for (const ori of orientations) {
        const yRaw = this.findY(i, ori.w);
        if (yRaw === null) continue;
        // Shift if needed to avoid no-go zones
        let y = yRaw;
        let x = this.nodes[i].x;
        let blocked = false;
        for (let guard = 0; guard < 12; guard++) {
          if (y + ori.h > this.binH) {
            blocked = true;
            break;
          }
          const testRect: FixedRect = { x, y, w: ori.w, h: ori.h };
          const hitZone = this.noGoZones.find((z) => rectsOverlap(testRect, z));
          if (hitZone) {
            y = hitZone.y + hitZone.h;
            continue;
          }
          break;
        }
        if (blocked || !this.fitsAt(x, y, ori.w, ori.h)) continue;
        const score1 = y + ori.h;
        const score2 = x;
        if (!best || score1 < best.score1 || (score1 === best.score1 && score2 < best.score2)) {
          best = { x, y, w: ori.w, h: ori.h, rotated: ori.rotated, score1, score2, nodeIndex: i };
        }
      }
    }
    return best;
  }

  place(candidate: CandidatePlacement & { nodeIndex: number }): void {
    this.placed.push({ x: candidate.x, y: candidate.y, w: candidate.w, h: candidate.h });
    const reserveW = candidate.x + candidate.w < this.binW ? Math.min(candidate.w + this.gap, this.binW - candidate.x) : candidate.w;
    const reserveH = candidate.y + candidate.h < this.binH ? Math.min(candidate.h + this.gap, this.binH - candidate.y) : candidate.h;
    const newNode = { x: candidate.x, y: candidate.y + reserveH, w: reserveW };

    this.nodes.splice(candidate.nodeIndex, 0, newNode);
    for (let i = candidate.nodeIndex + 1; i < this.nodes.length; i++) {
      const prev = this.nodes[i - 1];
      const cur = this.nodes[i];
      if (cur.x < prev.x + prev.w) {
        const shrink = prev.x + prev.w - cur.x;
        cur.x += shrink;
        cur.w -= shrink;
        if (cur.w <= 0) {
          this.nodes.splice(i, 1);
          i--;
        } else {
          break;
        }
      } else {
        break;
      }
    }
    // Merge adjacent equal-height nodes
    for (let i = 0; i < this.nodes.length - 1; i++) {
      if (this.nodes[i].y === this.nodes[i + 1].y) {
        this.nodes[i].w += this.nodes[i + 1].w;
        this.nodes.splice(i + 1, 1);
        i--;
      }
    }
  }
}

class GuillotineBin {
  private freeRects: FixedRect[];
  private binW: number;
  private binH: number;
  private gap: number;

  constructor(binW: number, binH: number, gap: number, noGoZones: FixedRect[]) {
    this.binW = binW;
    this.binH = binH;
    this.gap = gap;
    this.freeRects = [{ x: 0, y: 0, w: binW, h: binH }];
    for (const z of noGoZones) {
      this.freeRects = splitFreeRects(this.freeRects, z);
    }
  }

  findBest(item: PieceItem): (CandidatePlacement & { rectIndex: number }) | null {
    const orientations: Array<{ w: number; h: number; rotated: boolean }> = [
      { w: item.fw, h: item.fh, rotated: false },
    ];
    if (item.allowRotate && item.fw !== item.fh) {
      orientations.push({ w: item.fh, h: item.fw, rotated: true });
    }
    let best: (CandidatePlacement & { rectIndex: number }) | null = null;
    for (let i = 0; i < this.freeRects.length; i++) {
      const r = this.freeRects[i];
      for (const ori of orientations) {
        if (ori.w > r.w || ori.h > r.h) continue;
        const score1 = Math.min(r.w - ori.w, r.h - ori.h);
        const score2 = Math.max(r.w - ori.w, r.h - ori.h);
        if (!best || score1 < best.score1 || (score1 === best.score1 && score2 < best.score2)) {
          best = { x: r.x, y: r.y, w: ori.w, h: ori.h, rotated: ori.rotated, score1, score2, rectIndex: i };
        }
      }
    }
    return best;
  }

  place(candidate: CandidatePlacement & { rectIndex: number }): void {
    const r = this.freeRects[candidate.rectIndex];
    this.freeRects.splice(candidate.rectIndex, 1);

    const ew = candidate.x + candidate.w < this.binW ? Math.min(candidate.w + this.gap, r.w) : candidate.w;
    const eh = candidate.y + candidate.h < this.binH ? Math.min(candidate.h + this.gap, r.h) : candidate.h;
    const rightW = r.w - ew;
    const bottomH = r.h - eh;

    // Split by Shorter Leftover Axis heuristic
    if (rightW < bottomH) {
      if (rightW > 0) this.freeRects.push({ x: r.x + ew, y: r.y, w: rightW, h: eh });
      if (bottomH > 0) this.freeRects.push({ x: r.x, y: r.y + eh, w: r.w, h: bottomH });
    } else {
      if (bottomH > 0) this.freeRects.push({ x: r.x, y: r.y + eh, w: ew, h: bottomH });
      if (rightW > 0) this.freeRects.push({ x: r.x + ew, y: r.y, w: rightW, h: r.h });
    }
  }
}

function sortItems(items: PieceItem[], order: SortOrderId): PieceItem[] {
  const copy = [...items];
  copy.sort((a, b) => {
    switch (order) {
      case 'area-desc':
        return b.fw * b.fh - a.fw * a.fh || Math.max(b.fw, b.fh) - Math.max(a.fw, a.fh);
      case 'maxside-desc':
        return Math.max(b.fw, b.fh) - Math.max(a.fw, a.fh) || b.fw * b.fh - a.fw * a.fh;
      case 'height-desc':
        return b.fh - a.fh || b.fw - a.fw;
      case 'perimeter-desc':
        return b.fw + b.fh - (a.fw + a.fh) || b.fw * b.fh - a.fw * a.fh;
    }
  });
  return copy;
}

function runSingleAttempt(
  input: NestingInput,
  items: PieceItem[],
  algorithm: PackingAlgorithmId,
  sortOrder: SortOrderId,
  usableW: number,
  usableH: number,
  marginLeft: number,
  marginTop: number,
  gap: number,
  noGoLocal: FixedRect[]
): { placed: PlacedPiece[]; unplaced: UnplacedPiece[]; sheetCount: number; rollUsedUsableH: number } {
  const sorted = sortItems(items, sortOrder);
  const placed: PlacedPiece[] = [];
  const unplaced: UnplacedPiece[] = [];

  const createBin = () => {
    if (algorithm === 'maxrects-bssf') return new MaxRectsBin(usableW, usableH, gap, 'bssf', noGoLocal);
    if (algorithm === 'maxrects-baf') return new MaxRectsBin(usableW, usableH, gap, 'baf', noGoLocal);
    if (algorithm === 'maxrects-bl') return new MaxRectsBin(usableW, usableH, gap, 'bl', noGoLocal);
    if (algorithm === 'skyline-bl') return new SkylineBin(usableW, usableH, gap, noGoLocal);
    return new GuillotineBin(usableW, usableH, gap, noGoLocal);
  };

  type AnyBin = ReturnType<typeof createBin>;
  const bins: AnyBin[] = [];
  const maxSheets = input.mode === 'roll' ? 1 : Math.max(1, sorted.length);

  for (const item of sorted) {
    // Hard check: can piece fit at all in empty usable area?
    const fitsNormal = item.fw <= usableW && item.fh <= usableH;
    const fitsRotated = item.allowRotate && item.fh <= usableW && item.fw <= usableH;
    if (!fitsNormal && !fitsRotated) {
      unplaced.push({
        instanceId: item.instanceId,
        designId: item.designId,
        name: item.name,
        widthMm: item.originalWidthMm,
        heightMm: item.originalHeightMm,
        allowRotate: item.allowRotate,
        reason:
          !item.allowRotate && item.fh <= usableW && item.fw <= usableH
            ? 'لا تتسع إلا بالتدوير 90°، والتدوير غير مسموح لهذه القطعة.'
            : 'أبعاد القطعة أكبر من مساحة الطباعة الصافية (بعد خصم الهوامش).',
      });
      continue;
    }

    let placedInBin = false;
    for (let s = 0; s < bins.length; s++) {
      const bin = bins[s];
      const cand = bin.findBest(item);
      if (cand) {
        (bin as { place: (c: unknown) => void }).place(cand);
        const fx = marginLeft + cand.x;
        const fy = marginTop + cand.y;
        placed.push({
          instanceId: item.instanceId,
          designId: item.designId,
          name: item.name,
          color: item.color,
          sheetIndex: s,
          fx,
          fy,
          fw: cand.w,
          fh: cand.h,
          xMm: fixedToMm(fx),
          yMm: fixedToMm(fy),
          widthMm: fixedToMm(cand.w),
          heightMm: fixedToMm(cand.h),
          originalWidthMm: item.originalWidthMm,
          originalHeightMm: item.originalHeightMm,
          rotated: cand.rotated,
          allowRotate: item.allowRotate,
        });
        placedInBin = true;
        break;
      }
    }

    if (!placedInBin) {
      if (bins.length < maxSheets) {
        const newBin = createBin();
        const cand = newBin.findBest(item);
        if (cand) {
          (newBin as { place: (c: unknown) => void }).place(cand);
          const s = bins.length;
          bins.push(newBin);
          const fx = marginLeft + cand.x;
          const fy = marginTop + cand.y;
          placed.push({
            instanceId: item.instanceId,
            designId: item.designId,
            name: item.name,
            color: item.color,
            sheetIndex: s,
            fx,
            fy,
            fw: cand.w,
            fh: cand.h,
            xMm: fixedToMm(fx),
            yMm: fixedToMm(fy),
            widthMm: fixedToMm(cand.w),
            heightMm: fixedToMm(cand.h),
            originalWidthMm: item.originalWidthMm,
            originalHeightMm: item.originalHeightMm,
            rotated: cand.rotated,
            allowRotate: item.allowRotate,
          });
          continue;
        }
      }
      unplaced.push({
        instanceId: item.instanceId,
        designId: item.designId,
        name: item.name,
        widthMm: item.originalWidthMm,
        heightMm: item.originalHeightMm,
        allowRotate: item.allowRotate,
        reason: 'لم تتوفر مساحة مناسبة بسبب المناطق الممنوعة أو ارتفاع الرول الأقصى للحساب.',
      });
    }
  }

  let rollUsedUsableH = 0;
  for (const p of placed) {
    if (p.sheetIndex === 0) {
      rollUsedUsableH = Math.max(rollUsedUsableH, p.fy + p.fh - marginTop);
    }
  }
  return {
    placed,
    unplaced,
    sheetCount: Math.max(bins.length, placed.length > 0 ? 1 : 0),
    rollUsedUsableH,
  };
}

export function validateNestingLayout(
  input: NestingInput,
  placed: PlacedPiece[],
  unplacedCount: number,
  requiredCount: number,
  rollLengthMm?: number
): NestingValidationIssue[] {
  const issues: NestingValidationIssue[] = [];
  const matW = mmToFixed(input.materialWidthMm);
  const matH = mmToFixed(
    input.mode === 'roll' ? (rollLengthMm ?? Math.max(input.materialHeightMm, 100000)) : input.materialHeightMm
  );
  const mTop = mmToFixed(input.marginTopMm);
  const mRight = mmToFixed(input.marginRightMm);
  const mBottom = mmToFixed(input.marginBottomMm);
  const mLeft = mmToFixed(input.marginLeftMm);

  const noGoFixed: FixedRect[] = (input.noGoZones ?? []).map((z) => ({
    x: mmToFixed(z.xMm),
    y: mmToFixed(z.yMm),
    w: mmToFixed(z.widthMm),
    h: mmToFixed(z.heightMm),
  }));

  if (placed.length + unplacedCount !== requiredCount) {
    issues.push({
      type: 'count-mismatch',
      message: `عدم تطابق العدد: المطلوب ${requiredCount}، الموضوع ${placed.length}، المتبقي ${unplacedCount}.`,
      pieceIds: [],
    });
  }

  for (let i = 0; i < placed.length; i++) {
    const a = placed[i];
    if (a.rotated && !a.allowRotate) {
      issues.push({
        type: 'rotation-forbidden',
        message: `القطعة "${a.name}" مدورة رغم أن التدوير غير مسموح.`,
        pieceIds: [a.instanceId],
      });
    }
    if (a.fx < 0 || a.fy < 0 || a.fx + a.fw > matW || (input.mode === 'sheet' && a.fy + a.fh > matH)) {
      issues.push({
        type: 'out-of-bounds',
        message: `القطعة "${a.name}" خارج حدود المادة.`,
        pieceIds: [a.instanceId],
      });
    } else if (
      a.fx < mLeft ||
      a.fy < mTop ||
      a.fx + a.fw > matW - mRight ||
      (input.mode === 'sheet' && a.fy + a.fh > matH - mBottom)
    ) {
      issues.push({
        type: 'margin-violation',
        message: `القطعة "${a.name}" تتجاوز الهوامش المحددة.`,
        pieceIds: [a.instanceId],
      });
    }

    const rectA: FixedRect = { x: a.fx, y: a.fy, w: a.fw, h: a.fh };
    for (const z of noGoFixed) {
      if (rectsOverlap(rectA, z)) {
        issues.push({
          type: 'nogo-overlap',
          message: `القطعة "${a.name}" تتداخل مع منطقة ممنوعة.`,
          pieceIds: [a.instanceId],
        });
      }
    }

    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j];
      if (a.sheetIndex !== b.sheetIndex) continue;
      if (rectsOverlap(rectA, { x: b.fx, y: b.fy, w: b.fw, h: b.fh })) {
        issues.push({
          type: 'overlap',
          message: `تداخل بين "${a.name}" و"${b.name}" في الصفحة ${a.sheetIndex + 1}.`,
          pieceIds: [a.instanceId, b.instanceId],
        });
      }
    }
  }
  return issues;
}

export function solveNesting(input: NestingInput): NestingResult {
  const warnings: string[] = [];

  if (input.materialWidthMm <= 0) {
    throw new Error('عرض المادة يجب أن يكون أكبر من صفر.');
  }
  if (input.mode === 'sheet' && input.materialHeightMm <= 0) {
    throw new Error('ارتفاع الورقة يجب أن يكون أكبر من صفر.');
  }
  if (
    input.marginTopMm < 0 ||
    input.marginRightMm < 0 ||
    input.marginBottomMm < 0 ||
    input.marginLeftMm < 0 ||
    input.gapMm < 0
  ) {
    throw new Error('الهوامش والفاصل لا يمكن أن تكون سالبة.');
  }

  const matW = mmToFixed(input.materialWidthMm);
  const mTop = mmToFixed(input.marginTopMm);
  const mRight = mmToFixed(input.marginRightMm);
  const mBottom = mmToFixed(input.marginBottomMm);
  const mLeft = mmToFixed(input.marginLeftMm);
  const gap = mmToFixed(input.gapMm);

  const usableW = matW - mLeft - mRight;
  if (usableW <= 0) {
    throw new Error('الهوامش الجانبية تستهلك كامل عرض المادة أو تتجاوزه.');
  }

  const items: PieceItem[] = [];
  for (const d of input.designs) {
    if (d.widthMm <= 0 || d.heightMm <= 0) {
      throw new Error(`أبعاد التصميم "${d.name}" يجب أن تكون أكبر من صفر.`);
    }
    if (!Number.isInteger(d.quantity) || d.quantity <= 0) {
      throw new Error(`كمية التصميم "${d.name}" يجب أن تكون عدداً صحيحاً موجباً.`);
    }
    const fw = mmToFixed(d.widthMm);
    const fh = mmToFixed(d.heightMm);
    for (let k = 0; k < d.quantity; k++) {
      items.push({
        instanceId: `${d.id}_${k + 1}`,
        designId: d.id,
        name: d.name,
        color: d.color,
        fw,
        fh,
        originalWidthMm: d.widthMm,
        originalHeightMm: d.heightMm,
        allowRotate: d.allowRotate,
      });
    }
  }

  if (items.length === 0) {
    throw new Error('أضف تصميماً واحداً على الأقل قبل بدء الترتيب.');
  }

  // Compute safe upper bound height for roll packing (sum of max sides + gaps)
  const totalEstimatedStack = items.reduce((acc, it) => acc + Math.max(it.fw, it.fh) + gap, 0);
  const maxRollUsableH = Math.max(totalEstimatedStack + mmToFixed(200), mmToFixed(500));

  const usableH =
    input.mode === 'roll'
      ? maxRollUsableH
      : mmToFixed(input.materialHeightMm) - mTop - mBottom;

  if (input.mode === 'sheet' && usableH <= 0) {
    throw new Error('الهوامش العلوية والسفلية تستهلك كامل ارتفاع الورقة أو تتجاوزه.');
  }

  // Translate no-go zones into usable bin local coordinates
  const noGoLocal: FixedRect[] = (input.noGoZones ?? [])
    .map((z) => {
      const x1 = Math.max(0, mmToFixed(z.xMm) - mLeft);
      const y1 = Math.max(0, mmToFixed(z.yMm) - mTop);
      const x2 = Math.min(usableW, mmToFixed(z.xMm + z.widthMm) - mLeft);
      const y2 = Math.min(usableH, mmToFixed(z.yMm + z.heightMm) - mTop);
      return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    })
    .filter((r) => r.w > 0 && r.h > 0);

  const algorithms: PackingAlgorithmId[] = [
    'maxrects-bssf',
    'maxrects-baf',
    'maxrects-bl',
    'skyline-bl',
    'guillotine-bssf',
  ];
  const orders: SortOrderId[] = ['area-desc', 'maxside-desc', 'height-desc', 'perimeter-desc'];

  let bestAttempt: {
    algo: PackingAlgorithmId;
    order: SortOrderId;
    placed: PlacedPiece[];
    unplaced: UnplacedPiece[];
    sheetCount: number;
    rollUsedUsableH: number;
  } | null = null;
  let triedCandidates = 0;

  for (const algo of algorithms) {
    for (const order of orders) {
      triedCandidates++;
      const res = runSingleAttempt(
        input,
        items,
        algo,
        order,
        usableW,
        usableH,
        mLeft,
        mTop,
        gap,
        noGoLocal
      );
      if (!bestAttempt) {
        bestAttempt = { algo, order, ...res };
        continue;
      }
      // Ranking: 1) most placed pieces, 2) fewer sheets (sheet mode) / shorter roll (roll mode), 3) shorter height used
      const betterPlaced = res.placed.length > bestAttempt.placed.length;
      const samePlaced = res.placed.length === bestAttempt.placed.length;
      const betterSheets = res.sheetCount < bestAttempt.sheetCount;
      const sameSheets = res.sheetCount === bestAttempt.sheetCount;
      const betterRoll = res.rollUsedUsableH < bestAttempt.rollUsedUsableH;

      if (
        betterPlaced ||
        (samePlaced && input.mode === 'sheet' && betterSheets) ||
        (samePlaced && input.mode === 'roll' && betterRoll) ||
        (samePlaced && sameSheets && input.mode === 'sheet' && betterRoll)
      ) {
        bestAttempt = { algo, order, ...res };
      }
    }
  }

  const best = bestAttempt!;
  const rollLengthMm =
    input.mode === 'roll'
      ? best.placed.length > 0
        ? fixedToMm(best.rollUsedUsableH + mTop + mBottom)
        : input.marginTopMm + input.marginBottomMm
      : input.materialHeightMm;

  const sheets: SheetSummary[] = [];
  for (let s = 0; s < best.sheetCount; s++) {
    const piecesOnSheet = best.placed.filter((p) => p.sheetIndex === s);
    const usedAreaMm2 = piecesOnSheet.reduce((acc, p) => acc + p.widthMm * p.heightMm, 0);
    const sheetH = input.mode === 'roll' ? rollLengthMm : input.materialHeightMm;
    const matArea = input.materialWidthMm * sheetH;
    sheets.push({
      sheetIndex: s,
      widthMm: input.materialWidthMm,
      heightMm: roundClean(sheetH, 2),
      piecesCount: piecesOnSheet.length,
      usedAreaMm2: roundClean(usedAreaMm2, 1),
      materialAreaMm2: roundClean(matArea, 1),
      utilizationPct: matArea > 0 ? roundClean((usedAreaMm2 / matArea) * 100, 1) : 0,
    });
  }

  const totalPiecesAreaMm2 = roundClean(
    best.placed.reduce((acc, p) => acc + p.widthMm * p.heightMm, 0),
    1
  );
  const totalMaterialAreaMm2 = roundClean(
    sheets.reduce((acc, s) => acc + s.materialAreaMm2, 0),
    1
  );
  const utilizationPct =
    totalMaterialAreaMm2 > 0
      ? roundClean((totalPiecesAreaMm2 / totalMaterialAreaMm2) * 100, 1)
      : 0;
  const wasteAreaMm2 = roundClean(Math.max(0, totalMaterialAreaMm2 - totalPiecesAreaMm2), 1);
  const rotatedCount = best.placed.filter((p) => p.rotated).length;

  const validationIssues = validateNestingLayout(
    input,
    best.placed,
    best.unplaced.length,
    items.length,
    rollLengthMm
  );

  if (best.unplaced.length > 0) {
    warnings.push(
      `لم تتسع ${best.unplaced.length} قطعة من أصل ${items.length}. لم يتم تصغير أي قطعة تلقائياً.`
    );
  }
  if (rotatedCount > 0) {
    warnings.push(`تم تدوير ${rotatedCount} قطعة بزاوية 90° (مميّزة بإطار أحمر وسهم واضح).`);
  }
  if (input.mode === 'roll' && rollLengthMm > 5080) {
    warnings.push(
      `طول الرول (${roundClean(rollLengthMm / 1000, 2)} م) يتجاوز الحد القياسي لصفحة PDF الواحدة (5.08 م). عند التصدير سيتم التنبيه.`
    );
  }
  if (validationIssues.length > 0) {
    warnings.push(`تم رصد ${validationIssues.length} ملاحظة تحقق هندسي.`);
  }

  return {
    mode: input.mode,
    algorithmUsed: best.algo,
    sortOrderUsed: best.order,
    triedCandidates,
    materialWidthMm: input.materialWidthMm,
    rollLengthMm: roundClean(rollLengthMm, 2),
    sheetCount: best.sheetCount,
    sheets,
    placed: best.placed,
    unplaced: best.unplaced,
    requiredCount: items.length,
    placedCount: best.placed.length,
    unplacedCount: best.unplaced.length,
    rotatedCount,
    totalPiecesAreaMm2,
    totalMaterialAreaMm2,
    utilizationPct,
    wasteAreaMm2,
    warnings,
    validationIssues,
    isValid: validationIssues.length === 0,
    isApproximate: true,
    inputSnapshot: input,
  };
}
