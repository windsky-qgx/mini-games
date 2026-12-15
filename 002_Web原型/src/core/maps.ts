import { DIRS, SQRT3, axialToPixel, keyOf, type Axial } from './geometry';
import { buildBoard, countInMapNeighbors, type Board } from './board';
import { SCORE } from './config';

export interface MapConfig {
  id: string;
  name: string;
  /** 卡片上的简介，如 "91 格 · 挑战" */
  blurb: string;
  shapeLabel: string;
  difficultyLabel: string;
  baseScore: number;
  /** 参考步数：离线模拟（scripts/simulate.ts）胜利对局的 P50 步数，人工确认后写死 */
  refSteps: number;
  /** 参考用时（秒） = 参考步数 × secondsPerRefStep */
  refSeconds: number;
  cells: Axial[];
  board: Board;
}

/* ------------------------------------------------------------------ */
/* 正六边形地图                                                         */
/* ------------------------------------------------------------------ */

export function regularHexCells(R: number): Axial[] {
  const cells: Axial[] = [];
  for (let q = -R; q <= R; q++) {
    for (let r = -R; r <= R; r++) {
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= R) {
        cells.push({ q, r });
      }
    }
  }
  return cells;
}

/* ------------------------------------------------------------------ */
/* 异形轮廓地图：固定参数 + 形状判定函数 → 固定格子集合（等价于手工地图数据） */
/* ------------------------------------------------------------------ */

type Point = [number, number];

function insidePolygon(x: number, y: number, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** 遍历足够大的固定范围，取「格心落在轮廓内」的格子 */
function outlineCells(pred: (x: number, y: number) => boolean, lim = 16): Axial[] {
  const cells: Axial[] = [];
  for (let r = -lim; r <= lim; r++) {
    for (let q = -lim; q <= lim; q++) {
      const { x, y } = axialToPixel({ q, r }, 1);
      if (pred(x, y)) cells.push({ q, r });
    }
  }
  return cells;
}

/** 选离提示点最近的非边缘格作为猫的出生格 */
function pickCatStart(cells: Axial[], hint: Point): Axial {
  const set = new Set(cells.map(keyOf));
  const interior = cells.filter((c) => countInMapNeighbors(set, c) === 6);
  let best = interior[0];
  let bestD = Infinity;
  for (const c of interior) {
    const { x, y } = axialToPixel(c, 1);
    const d = (x - hint[0]) ** 2 + (y - hint[1]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/** 心形：经典心形曲线 (X²+Y²−1)³ − X²Y³ ≤ 0（Y 轴翻转到屏幕坐标） */
const HEART_SCALE = 8.4;
function heartCells(): Axial[] {
  return outlineCells((x, y) => {
    const X = x / HEART_SCALE;
    const Y = -y / HEART_SCALE;
    const a = X * X + Y * Y - 1;
    return a * a * a - X * X * Y * Y * Y <= 0;
  });
}

/** 星形：五角星多边形（外半径 13.4 / 内半径 6.1） */
function starCells(): Axial[] {
  const outer = 13.4;
  const inner = 6.1;
  const pts: Point[] = [];
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? outer : inner;
    pts.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
  }
  return outlineCells((x, y) => insidePolygon(x, y, pts));
}

/** 猫头形：椭圆脸 + 两只三角耳 */
function catHeadCells(): Axial[] {
  const cy = 2.4;
  const rx = 8.2;
  const ry = 7.4;
  const earL: Point[] = [
    [-7.6, -2.0],
    [-5.6, -12.6],
    [-1.2, -6.0],
  ];
  const earR: Point[] = earL.map(([x, y]) => [-x, y] as Point);
  return outlineCells((x, y) => {
    const inHead = (x / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
    return inHead || insidePolygon(x, y, earL) || insidePolygon(x, y, earR);
  });
}

/* ------------------------------------------------------------------ */
/* 地图清单                                                             */
/* ------------------------------------------------------------------ */

interface MapSeed {
  id: string;
  name: string;
  shapeLabel: string;
  difficultyLabel: string;
  baseScore: number;
  refSteps: number;
  cells: Axial[];
  catStart: Axial;
}

function makeMap(seed: MapSeed): MapConfig {
  const board = buildBoard(seed.id, seed.cells, seed.catStart);
  return {
    id: seed.id,
    name: seed.name,
    shapeLabel: seed.shapeLabel,
    difficultyLabel: seed.difficultyLabel,
    blurb: `${board.cells.length} 格 · ${seed.difficultyLabel}`,
    baseScore: seed.baseScore,
    refSteps: seed.refSteps,
    refSeconds: seed.refSteps * SCORE.secondsPerRefStep,
    cells: seed.cells,
    board,
  };
}

function hexMap(id: string, name: string, R: number, difficulty: string, baseScore: number, refSteps: number): MapConfig {
  return makeMap({
    id,
    name,
    shapeLabel: `正六边形 R${R}`,
    difficultyLabel: difficulty,
    baseScore,
    refSteps,
    cells: regularHexCells(R),
    catStart: { q: 0, r: 0 },
  });
}

function outlineMap(
  id: string,
  name: string,
  difficulty: string,
  cells: Axial[],
  hint: Point,
  baseScore: number,
  refSteps: number,
): MapConfig {
  return makeMap({
    id,
    name,
    shapeLabel: '异形轮廓',
    difficultyLabel: difficulty,
    baseScore,
    refSteps,
    cells,
    catStart: pickCatStart(cells, hint),
  });
}

/**
 * 6 张地图（顺序即地图选择页顺序）。
 * 难度标签 / 基础分 / 参考步数来自离线模拟（每图 2000 局，猫 6:3:1 权重，
 * 玩家为最小化猫可达区域的策略），见 PRD 3.3 与 3.6：
 *   hex-r5  胜率 23.1%  P50=14  → 挑战 200 分
 *   hex-r6  胜率 33.5%  P50=15  → 进阶 150 分
 *   hex-r7  胜率 43.7%  P50=16  → 入门 100 分
 *   heart   胜率 24.9%  P50=16  → 挑战 200 分
 *   star    胜率 20.8%  P50=16  → 挑战 200 分
 *   cat-head 胜率 22.3% P50=14  → 挑战 200 分
 */
export const MAPS: MapConfig[] = [
  hexMap('hex-r5', '六边形·小', 5, '挑战', 200, 14),
  hexMap('hex-r6', '六边形·中', 6, '进阶', 150, 15),
  hexMap('hex-r7', '六边形·大', 7, '入门', 100, 16),
  outlineMap('heart', '心形', '挑战', heartCells(), [0, 0.5], 200, 16),
  outlineMap('star', '星形', '挑战', starCells(), [0, 0], 200, 16),
  outlineMap('cat-head', '猫头形', '挑战', catHeadCells(), [0, 2.4], 200, 14),
];

export const MAP_BY_ID: Record<string, MapConfig> = Object.fromEntries(MAPS.map((m) => [m.id, m]));

export function getMap(id: string): MapConfig | undefined {
  return MAP_BY_ID[id];
}

/** 校验地图数据（测试与模拟脚本用）：返回错误列表，空数组表示通过 */
export function validateMap(map: MapConfig): string[] {
  const errors: string[] = [];
  const { board } = map;
  const n = board.cells.length;
  if (n === 0) return ['empty map'];
  // 1. 连通性（从猫的出生格出发）
  const seen = new Uint8Array(n);
  const stack = [board.catStart];
  seen[board.catStart] = 1;
  let count = 0;
  while (stack.length) {
    const cur = stack.pop()!;
    count++;
    for (const nb of board.neighbors[cur]) {
      if (!seen[nb]) {
        seen[nb] = 1;
        stack.push(nb);
      }
    }
  }
  if (count !== n) errors.push(`disconnected: reached ${count}/${n}`);
  // 2. 边缘格
  if (!board.isEdge.some(Boolean)) errors.push('no edge cells');
  // 3. 邻接对称性
  for (let i = 0; i < n; i++) {
    for (const nb of board.neighbors[i]) {
      if (!board.neighbors[nb].includes(i)) errors.push(`asymmetric neighbors ${i}<->${nb}`);
    }
  }
  // 4. 方向表自检
  if (DIRS.some((d) => Math.max(Math.abs(d.q), Math.abs(d.r), Math.abs(d.q + d.r)) !== 1)) {
    errors.push('bad DIRS');
  }
  // 5. 像素换算自检（相邻方向间距 = √3 × size）
  const p0 = axialToPixel({ q: 0, r: 0 }, 1);
  for (const d of DIRS) {
    const p = axialToPixel(d, 1);
    if (Math.abs(Math.hypot(p.x - p0.x, p.y - p0.y) - SQRT3) > 1e-9) errors.push('bad pixel distance');
  }
  return errors;
}
