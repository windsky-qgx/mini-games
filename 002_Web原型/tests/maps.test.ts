import { describe, expect, it } from 'vitest';
import { DIRS, axialToPixel, hexDistance, keyOf, SQRT3 } from '../src/core/geometry';
import { buildBoard } from '../src/core/board';
import { MAPS, getMap, regularHexCells, validateMap } from '../src/core/maps';
import { SCORE } from '../src/core/config';

describe('geometry', () => {
  it('has 6 unique unit directions', () => {
    expect(DIRS).toHaveLength(6);
    const keys = new Set(DIRS.map(keyOf));
    expect(keys.size).toBe(6);
  });

  it('converts axial to pixel with neighbour spacing √3 × size', () => {
    const p0 = axialToPixel({ q: 0, r: 0 }, 1);
    for (const d of DIRS) {
      const p = axialToPixel(d, 1);
      expect(Math.hypot(p.x - p0.x, p.y - p0.y)).toBeCloseTo(SQRT3, 9);
    }
  });

  it('computes hex distance', () => {
    expect(hexDistance({ q: 0, r: 0 }, { q: 3, r: -1 })).toBe(3);
    expect(hexDistance({ q: 2, r: 2 }, { q: 2, r: 2 })).toBe(0);
  });
});

describe('regularHexCells', () => {
  it('produces 3R(R+1)+1 cells for R = 5, 6, 7', () => {
    expect(regularHexCells(5)).toHaveLength(91);
    expect(regularHexCells(6)).toHaveLength(127);
    expect(regularHexCells(7)).toHaveLength(169);
    expect(regularHexCells(4)).toHaveLength(61);
  });

  it('has no duplicate cells and always contains the centre', () => {
    for (const R of [5, 6, 7]) {
      const cells = regularHexCells(R);
      const keys = cells.map(keyOf);
      expect(new Set(keys).size).toBe(cells.length);
      expect(keys).toContain('0,0');
    }
  });
});

describe('MAPS', () => {
  it('defines exactly the 6 maps in display order', () => {
    expect(MAPS.map((m) => m.id)).toEqual(['hex-r5', 'hex-r6', 'hex-r7', 'heart', 'star', 'cat-head']);
    expect(getMap('heart')?.name).toBe('心形');
    expect(getMap('nope')).toBeUndefined();
  });

  it('every map is valid: connected, symmetric, has edges, cat on an interior cell', () => {
    for (const map of MAPS) {
      expect(validateMap(map), map.id).toEqual([]);
      expect(map.board.isEdge[map.board.catStart], `${map.id} catStart`).toBe(false);
    }
  });

  it('regular hex maps have 91 / 127 / 169 cells with the cat at the centre', () => {
    expect(getMap('hex-r5')!.board.cells).toHaveLength(91);
    expect(getMap('hex-r6')!.board.cells).toHaveLength(127);
    expect(getMap('hex-r7')!.board.cells).toHaveLength(169);
    for (const id of ['hex-r5', 'hex-r6', 'hex-r7']) {
      const b = getMap(id)!.board;
      expect(b.cells[b.catStart]).toEqual({ q: 0, r: 0 });
    }
  });

  it('irregular outline maps are pure outlines of a sensible size (85–130 cells)', () => {
    for (const id of ['heart', 'star', 'cat-head']) {
      const b = getMap(id)!.board;
      expect(b.cells.length, id).toBeGreaterThanOrEqual(85);
      expect(b.cells.length, id).toBeLessThanOrEqual(130);
      expect(b.cells.some((c) => c.q === 0 && c.r === 0), `${id} contains origin`).toBe(true);
    }
  });

  it('calibrated tuning values from the simulation are filled in', () => {
    const expected: Record<string, { refSteps: number; baseScore: number; difficulty: string }> = {
      'hex-r5': { refSteps: 14, baseScore: 200, difficulty: '挑战' },
      'hex-r6': { refSteps: 15, baseScore: 150, difficulty: '进阶' },
      'hex-r7': { refSteps: 16, baseScore: 100, difficulty: '入门' },
      heart: { refSteps: 16, baseScore: 200, difficulty: '挑战' },
      star: { refSteps: 16, baseScore: 200, difficulty: '挑战' },
      'cat-head': { refSteps: 14, baseScore: 200, difficulty: '挑战' },
    };
    for (const map of MAPS) {
      const e = expected[map.id];
      expect(map.refSteps, map.id).toBe(e.refSteps);
      expect(map.refSeconds, map.id).toBe(e.refSteps * SCORE.secondsPerRefStep);
      expect(map.baseScore, map.id).toBe(e.baseScore);
      expect(map.difficultyLabel, map.id).toBe(e.difficulty);
    }
  });
});

describe('buildBoard', () => {
  it('rejects duplicate cells and a cat start outside / on the edge', () => {
    expect(() => buildBoard('dup', [{ q: 0, r: 0 }, { q: 0, r: 0 }], { q: 0, r: 0 })).toThrow();
    expect(() => buildBoard('out', regularHexCells(3), { q: 9, r: 9 })).toThrow();
    const ringOnly = regularHexCells(2).filter((c) => hexDistance(c, { q: 0, r: 0 }) >= 1);
    expect(() => buildBoard('edge', ringOnly, { q: 1, r: 0 })).toThrow();
  });
});
