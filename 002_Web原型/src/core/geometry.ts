/** 六边形网格的基础几何：轴向坐标、方向、像素换算 */

export interface Axial {
  q: number;
  r: number;
}

/** 6 个相邻方向（顺序即权重抽取时的固定顺序） */
export const DIRS: readonly Axial[] = [
  { q: 1, r: 0 }, // 0 东
  { q: 1, r: -1 }, // 1 东北
  { q: 0, r: -1 }, // 2 西北
  { q: -1, r: 0 }, // 3 西
  { q: -1, r: 1 }, // 4 西南
  { q: 0, r: 1 }, // 5 东南
];

export const SQRT3 = Math.sqrt(3);

export function keyOf(c: Axial): string {
  return `${c.q},${c.r}`;
}

/** pointy-top 六边形：轴向坐标 → 像素坐标（size = 中心到顶点距离） */
export function axialToPixel(c: Axial, size = 1): { x: number; y: number } {
  return {
    x: size * SQRT3 * (c.q + c.r / 2),
    y: size * 1.5 * c.r,
  };
}

/** 两个轴向坐标之间的六边形距离 */
export function hexDistance(a: Axial, b: Axial): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}
