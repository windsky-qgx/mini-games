import { DIRS, keyOf, type Axial } from './geometry';

/**
 * 棋盘索引：把格子集合编译成数组下标结构，供规则与 AI 高速访问。
 * 下标 0..N-1 对应 cells 数组。
 */
export interface Board {
  id: string;
  cells: Axial[];
  keys: string[];
  index: Map<string, number>;
  /** neighbors[i]：第 i 格在 DIRS 顺序下的棋盘内相邻格下标（不存在的方向跳过） */
  neighbors: number[][];
  /** 边缘格：在棋盘内相邻格数 < 6（正六边形最外圈 / 异形轮廓外圈） */
  isEdge: boolean[];
  /** 猫的出生格下标 */
  catStart: number;
}

export function countInMapNeighbors(cellSet: Set<string>, c: Axial): number {
  let n = 0;
  for (const d of DIRS) {
    if (cellSet.has(keyOf({ q: c.q + d.q, r: c.r + d.r }))) n++;
  }
  return n;
}

/** 构建棋盘索引。输入非法（重复格子、出生格不在棋盘内或落在边缘）时抛出错误。 */
export function buildBoard(id: string, cells: Axial[], catStartCell: Axial): Board {
  const index = new Map<string, number>();
  const keys: string[] = [];
  cells.forEach((c, i) => {
    const k = keyOf(c);
    if (index.has(k)) throw new Error(`[${id}] duplicate cell ${k}`);
    index.set(k, i);
    keys.push(k);
  });

  const neighbors: number[][] = cells.map((c) => {
    const list: number[] = [];
    for (const d of DIRS) {
      const j = index.get(keyOf({ q: c.q + d.q, r: c.r + d.r }));
      if (j !== undefined) list.push(j);
    }
    return list;
  });

  const isEdge = cells.map((_, i) => neighbors[i].length < 6);

  const catStart = index.get(keyOf(catStartCell));
  if (catStart === undefined) throw new Error(`[${id}] catStart not in cells`);
  if (isEdge[catStart]) throw new Error(`[${id}] catStart must not be an edge cell`);

  return { id, cells, keys, index, neighbors, isEdge, catStart };
}
