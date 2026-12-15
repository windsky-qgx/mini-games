import { describe, expect, it } from 'vitest';
import { hexDistance } from '../src/core/geometry';
import { getMap } from '../src/core/maps';
import { CAT_WEIGHTS, SCORE } from '../src/core/config';
import {
  canUndo,
  checkPlace,
  chooseCatMove,
  computeResult,
  createGame,
  edgeDistMap,
  floodArea,
  isTrapped,
  mulberryStep,
  moveCat,
  placeBlock,
  starsFor,
  undoMove,
  type GameState,
} from '../src/core/rules';

const r5 = getMap('hex-r5')!;
const board = r5.board;
const center = board.catStart;

/** 找到与中心六边形距离为 ring 的全部格子下标 */
function ring(radius: number): number[] {
  const out: number[] = [];
  board.cells.forEach((c, i) => {
    if (hexDistance(c, board.cells[center]) === radius) out.push(i);
  });
  return out;
}

function withBlocks(state: GameState, idxs: number[]): GameState {
  return { ...state, blocks: new Set(idxs) };
}

describe('createGame', () => {
  it('starts with empty board, cat at start, 1 undo, seed-driven rng', () => {
    const g = createGame(r5, 123);
    expect(g.cat).toBe(center);
    expect(g.blocks.size).toBe(0);
    expect(g.steps).toBe(0);
    expect(g.undoLeft).toBe(SCORE.undoPerGame);
    expect(g.status).toBe('playing');
    expect(g.history).toEqual([]);
    expect(g.usedUndo).toBe(false);
    expect(g.seed).toBe(123);
    expect(g.rngState).toBe(123);
  });
});

describe('BFS helpers', () => {
  it('edgeDistMap gives distance to nearest unblocked edge cell', () => {
    const dist = edgeDistMap(board, new Set());
    expect(dist[center]).toBe(5);
    // 中心周围 6 格距离为 4
    for (const nb of board.neighbors[center]) expect(dist[nb]).toBe(4);
    // 边缘格距离为 0
    for (let i = 0; i < board.cells.length; i++) {
      if (board.isEdge[i]) expect(dist[i]).toBe(0);
    }
  });

  it('floodArea counts the connected unblocked region', () => {
    expect(floodArea(board, new Set(), center)).toBe(91);
    expect(floodArea(board, new Set(ring(1)), center)).toBe(1);
    expect(floodArea(board, new Set([center]), center)).toBe(0);
  });
});

describe('isTrapped', () => {
  it('is false on an empty board', () => {
    expect(isTrapped(board, new Set(), center)).toBe(false);
  });

  it('is true when all 6 neighbours are blocked', () => {
    const blocks = new Set(board.neighbors[center]);
    expect(blocks.size).toBe(6);
    expect(isTrapped(board, blocks, center)).toBe(true);
  });

  it('is true when open cells remain but no path to any edge exists', () => {
    // 封住第 2 圈：中心 + 第 1 圈（7 格）仍是空地，但到不了边缘
    const blocks = new Set(ring(2));
    expect(blocks.size).toBe(12);
    expect(isTrapped(board, blocks, center)).toBe(true);
  });

  it('is false when a single gap to the outside remains', () => {
    const blocks = new Set(ring(2));
    const gap = ring(2)[0];
    blocks.delete(gap);
    expect(isTrapped(board, blocks, center)).toBe(false);
  });
});

describe('checkPlace', () => {
  it('reports ok / cat / block / out', () => {
    const g = withBlocks(createGame(r5, 1), [1]);
    expect(checkPlace(board, g, 2)).toBe('ok');
    expect(checkPlace(board, g, g.cat)).toBe('cat');
    expect(checkPlace(board, g, 1)).toBe('block');
    expect(checkPlace(board, g, -1)).toBe('out');
    expect(checkPlace(board, g, 999)).toBe('out');
  });
});

describe('placeBlock + moveCat', () => {
  it('places a block, increments steps, and does not mutate the previous state', () => {
    const g0 = createGame(r5, 7);
    const target = board.neighbors[center][0];
    const g1 = placeBlock(board, g0, target);
    expect(g1.blocks.has(target)).toBe(true);
    expect(g1.steps).toBe(1);
    expect(g1.status).toBe('playing');
    expect(g0.blocks.size).toBe(0);
    expect(g0.steps).toBe(0);
    expect(g1.history).toHaveLength(1);
    expect(g1.history[0]).toEqual({ blocked: target, catFrom: center, catTo: center });
  });

  it('wins immediately when the placed block traps the cat (cat does not move)', () => {
    const nbs = board.neighbors[center];
    const g = withBlocks(createGame(r5, 7), nbs.slice(0, 5));
    const g2 = placeBlock(board, g, nbs[5]);
    expect(g2.status).toBe('won');
    expect(g2.cat).toBe(center);
    expect(g2.steps).toBe(1); // 只统计玩家落子数，且该状态是从 steps=0 起的
    expect(g2.blocks.size).toBe(6);
  });

  it('moves the cat to an adjacent unblocked cell, updates history and consumes rng', () => {
    const target = ring(3)[0];
    const g1 = placeBlock(board, createGame(r5, 42), target);
    const g2 = moveCat(board, g1);
    expect(g2.cat).not.toBe(center);
    expect(board.neighbors[center]).toContain(g2.cat);
    expect(g2.blocks.has(g2.cat)).toBe(false);
    expect(g2.history[0].catFrom).toBe(center);
    expect(g2.history[0].catTo).toBe(g2.cat);
    expect(g2.steps).toBe(1);
    expect(g2.rngState).not.toBe(g1.rngState);
    expect(g2.status).toBe('playing');
  });

  it('loses when the cat reaches an edge cell', () => {
    // 猫在 (4,0)（离边缘 1 步）；封掉它其余 5 个邻格，只留一个边缘格
    const catIdx = board.index.get('4,0')!;
    expect(board.isEdge[catIdx]).toBe(false);
    const nbs = board.neighbors[catIdx];
    const edgeNb = nbs.find((n) => board.isEdge[n])!;
    const others = nbs.filter((n) => n !== edgeNb);
    const g: GameState = { ...createGame(r5, 9), cat: catIdx, blocks: new Set(others), history: [{ blocked: others[0], catFrom: catIdx, catTo: catIdx }], steps: 1 };
    const g2 = moveCat(board, g);
    expect(g2.cat).toBe(edgeNb);
    expect(g2.status).toBe('lost');
  });

  it('does nothing once the game is over', () => {
    const g: GameState = { ...createGame(r5, 1), status: 'won' };
    expect(moveCat(board, g)).toBe(g);
    const l: GameState = { ...createGame(r5, 1), status: 'lost' };
    expect(moveCat(board, l)).toBe(l);
  });

  it('is reproducible: same seed + same moves → identical sequence', () => {
    const play = (): number[] => {
      let g = createGame(r5, 2026);
      const trail: number[] = [];
      for (let t = 0; t < 4 && g.status === 'playing'; t++) {
        const cell = ring(3)[t * 5 % ring(3).length];
        g = placeBlock(board, g, cell);
        if (g.status === 'playing') g = moveCat(board, g);
        trail.push(g.cat);
      }
      return trail;
    };
    expect(play()).toEqual(play());
  });
});

describe('chooseCatMove (带边缘倾向的随机贪心)', () => {
  it('always picks an open neighbour in DIRS order', () => {
    const blocks = new Set<number>();
    for (const r of [0.001, 0.25, 0.5, 0.75, 0.999]) {
      const to = chooseCatMove(board, blocks, center, r);
      expect(board.neighbors[center]).toContain(to);
    }
  });

  it('picks the first closer neighbour when rand is 0 (weighted order)', () => {
    const catIdx = board.index.get('4,0')!;
    const to = chooseCatMove(board, new Set(), catIdx, 0);
    const nb = board.neighbors[catIdx][0];
    const dist = edgeDistMap(board, new Set());
    // 第一个邻居应当比当前位置更靠近边缘
    expect(dist[nb]).toBeLessThan(dist[catIdx]);
    expect(to).toBe(nb);
  });

  it('can still step sideways/backwards when rand is high', () => {
    const catIdx = board.index.get('4,0')!;
    const dist = edgeDistMap(board, new Set());
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) seen.add(chooseCatMove(board, new Set(), catIdx, i / 400));
    const nonCloser = [...seen].filter((n) => dist[n] >= dist[catIdx]);
    expect(nonCloser.length).toBeGreaterThan(0);
  });

  it('matches the configured weight distribution (closer 6 : same 3 : farther 1)', () => {
    // 在 (4,0)：3 个更近的邻格、2 个等距邻格、1 个更远邻格，总权重 = 3×6 + 2×3 + 1×1 = 25
    const catIdx = board.index.get('4,0')!;
    const dist = edgeDistMap(board, new Set());
    const counts = { closer: 0, same: 0, farther: 0 };
    const N = 5000;
    for (let i = 0; i < N; i++) {
      const to = chooseCatMove(board, new Set(), catIdx, i / N);
      if (dist[to] < dist[catIdx]) counts.closer++;
      else if (dist[to] === dist[catIdx]) counts.same++;
      else counts.farther++;
    }
    expect(counts.closer / N).toBeCloseTo((3 * CAT_WEIGHTS.closer) / 25, 1);
    expect(counts.same / N).toBeCloseTo((2 * CAT_WEIGHTS.same) / 25, 1);
    expect(counts.farther / N).toBeCloseTo(CAT_WEIGHTS.farther / 25, 1);
  });

  it('returns -1 when no open neighbour exists', () => {
    const blocks = new Set(board.neighbors[center]);
    expect(chooseCatMove(board, blocks, center, 0.5)).toBe(-1);
  });

  it('survives simulated random play without ever stepping on a block', () => {
    let state = mulberryStep(12345).state;
    let g = createGame(r5, state);
    for (let turn = 0; turn < 40 && g.status === 'playing'; turn++) {
      // 随便挑一个空格放障碍
      const empty: number[] = [];
      board.cells.forEach((_, i) => {
        if (!g.blocks.has(i) && i !== g.cat) empty.push(i);
      });
      const roll = mulberryStep(g.rngState);
      state = roll.state;
      const pick = empty[Math.floor(roll.value * empty.length)];
      g = placeBlock(board, g, pick);
      if (g.status !== 'playing') break;
      g = moveCat(board, g);
      expect(g.blocks.has(g.cat)).toBe(false);
      expect(g.steps).toBe(g.blocks.size);
      expect(g.history).toHaveLength(g.steps);
    }
    expect(['won', 'lost', 'playing']).toContain(g.status);
  });
});

describe('undo', () => {
  it('is available only in playing state, with undo left and at least one full turn', () => {
    expect(canUndo(createGame(r5, 1))).toBe(false);
    const g1 = moveCat(board, placeBlock(board, createGame(r5, 1), ring(3)[0]));
    expect(canUndo(g1)).toBe(true);
    expect(canUndo(undoMove(g1))).toBe(false);
    expect(canUndo({ ...g1, status: 'won' })).toBe(false);
    expect(canUndo({ ...g1, undoLeft: 0 })).toBe(false);
  });

  it('restores blocks, cat and steps of the previous turn with no penalty', () => {
    const g0 = createGame(r5, 5);
    const placed = ring(3)[2];
    const g1 = moveCat(board, placeBlock(board, g0, placed));
    const back = undoMove(g1);
    expect(back.blocks.size).toBe(0);
    expect(back.cat).toBe(center);
    expect(back.steps).toBe(0);
    expect(back.undoLeft).toBe(0);
    expect(back.usedUndo).toBe(true);
    expect(back.history).toEqual([]);
    expect(back.status).toBe('playing');
    // 再次撤销无效
    expect(undoMove(back)).toBe(back);
  });

  it('only reverts the last turn when several turns were played', () => {
    let g = createGame(r5, 5);
    const cells = [ring(3)[0], ring(3)[4], ring(3)[8]];
    const snapshots: GameState[] = [];
    for (const c of cells) {
      snapshots.push(g);
      g = moveCat(board, placeBlock(board, g, c));
    }
    const beforeLast = snapshots[2];
    const back = undoMove(g);
    expect([...back.blocks].sort()).toEqual([...beforeLast.blocks].sort());
    expect(back.cat).toBe(beforeLast.cat);
    expect(back.steps).toBe(beforeLast.steps);
  });
});

describe('scoring', () => {
  it('starsFor boundaries (refSteps = 14)', () => {
    expect(starsFor(1, 14)).toBe(3);
    expect(starsFor(14, 14)).toBe(3);
    expect(starsFor(15, 14)).toBe(2);
    expect(starsFor(18, 14)).toBe(2); // 14 × 1.3 = 18.2
    expect(starsFor(19, 14)).toBe(1);
  });

  it('computeResult: base + step bonus + capped time bonus; lose = 0', () => {
    const won: GameState = { ...createGame(r5, 1), status: 'won', steps: 14 };
    // hex-r5: base 200, refSteps 14, refSeconds 84
    expect(computeResult(won, r5, 30)).toEqual({ win: true, stars: 3, score: 200 + 0 + 54 });
    expect(computeResult(won, r5, 0)).toEqual({ win: true, stars: 3, score: 200 + 60 });
    expect(computeResult(won, r5, 84)).toEqual({ win: true, stars: 3, score: 200 });
    expect(computeResult(won, r5, 200)).toEqual({ win: true, stars: 3, score: 200 });
    const efficient: GameState = { ...won, steps: 11 };
    expect(computeResult(efficient, r5, 84)).toEqual({ win: true, stars: 3, score: 200 + 30 });
    const slow: GameState = { ...won, steps: 16 };
    expect(computeResult(slow, r5, 84)).toEqual({ win: true, stars: 2, score: 200 });
    const lost: GameState = { ...createGame(r5, 1), status: 'lost', steps: 9 };
    expect(computeResult(lost, r5, 20)).toEqual({ win: false, stars: 0, score: 0 });
    const playing: GameState = { ...createGame(r5, 1), steps: 3 };
    expect(computeResult(playing, r5, 5).win).toBe(false);
  });

  it('undo does not change the result of a winning game', () => {
    const won: GameState = { ...createGame(r5, 1), status: 'won', steps: 14 };
    const wonAfterUndo: GameState = { ...won, usedUndo: true, undoLeft: 0 };
    expect(computeResult(wonAfterUndo, r5, 40)).toEqual(computeResult(won, r5, 40));
  });
});
