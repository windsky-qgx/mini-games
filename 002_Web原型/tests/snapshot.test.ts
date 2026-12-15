import { describe, expect, it } from 'vitest';
import { getMap } from '../src/core/maps';
import {
  createGame,
  moveCat,
  placeBlock,
  restoreSnapshot,
  serializeSnapshot,
  type GameState,
} from '../src/core/rules';

const r5 = getMap('hex-r5')!;
const board = r5.board;

function playTurns(turns: number, seed = 2026): GameState {
  let g = createGame(r5, seed);
  let i = 0;
  for (let t = 0; t < turns && g.status === 'playing'; t++) {
    // 挑一个远处的空格落子
    let cell = -1;
    for (let k = 0; k < board.cells.length; k++) {
      const idx = (i + k) % board.cells.length;
      if (!g.blocks.has(idx) && idx !== g.cat && board.neighbors[g.cat].indexOf(idx) === -1) {
        cell = idx;
        i = idx + 1;
        break;
      }
    }
    g = placeBlock(board, g, cell);
    if (g.status === 'playing') g = moveCat(board, g);
  }
  return g;
}

describe('snapshot', () => {
  it('round-trips through JSON and resumes identical play', () => {
    const g = playTurns(3);
    const snap = serializeSnapshot(g, 4321, true);
    const raw = JSON.parse(JSON.stringify(snap)) as unknown;
    const restored = restoreSnapshot(raw, r5);
    expect(restored).not.toBeNull();
    const r = restored!;
    expect(r.elapsedMs).toBe(4321);
    expect(r.started).toBe(true);
    expect(r.state.mapId).toBe(g.mapId);
    expect(r.state.cat).toBe(g.cat);
    expect(r.state.steps).toBe(g.steps);
    expect(r.state.undoLeft).toBe(g.undoLeft);
    expect([...r.state.blocks].sort()).toEqual([...g.blocks].sort());
    expect(r.state.history).toEqual(g.history);
    expect(r.state.rngState).toBe(g.rngState);
    expect(r.state.seed).toBe(g.seed);

    // 恢复后继续玩，与未中断的状态完全一致
    const nextA = playOne(g);
    const nextB = playOne(r.state);
    expect(nextB.cat).toBe(nextA.cat);
    expect(nextB.status).toBe(nextA.status);
    expect(nextB.rngState).toBe(nextA.rngState);
  });

  it('restores a fresh game snapshot', () => {
    const g = createGame(r5, 77);
    const restored = restoreSnapshot(JSON.parse(JSON.stringify(serializeSnapshot(g, 0, false))), r5);
    expect(restored?.state.cat).toBe(board.catStart);
    expect(restored?.state.blocks.size).toBe(0);
    expect(restored?.started).toBe(false);
  });

  it('rejects tampered or foreign snapshots', () => {
    const g = playTurns(2);
    const good = serializeSnapshot(g, 100, true);
    const cases: unknown[] = [
      null,
      'nope',
      {},
      { ...good, v: 2 },
      { ...good, mapId: 'hex-r7' },
      { ...good, cat: 9999 },
      { ...good, cat: board.catStart, blocks: [...good.blocks, board.catStart].slice(0, good.blocks.length) },
      { ...good, blocks: [-1, ...good.blocks.slice(1)] },
      { ...good, blocks: good.blocks.slice(1) }, // 长度与 steps 不匹配
      { ...good, history: [[1, 2]] },
      { ...good, elapsedMs: -5 },
    ];
    for (const raw of cases) {
      const res = restoreSnapshot(raw, r5);
      if (res) {
        // 允许被规范化，但只允许合法内容：elapsedMs 修正为 0
        expect(res.elapsedMs).toBeGreaterThanOrEqual(0);
        expect(res.state.blocks.size).toBe(res.state.steps);
      }
    }
    // 明确应当被拒绝的项
    expect(restoreSnapshot(null, r5)).toBeNull();
    expect(restoreSnapshot({}, r5)).toBeNull();
    expect(restoreSnapshot({ ...good, v: 2 }, r5)).toBeNull();
    expect(restoreSnapshot({ ...good, mapId: 'hex-r7' }, r5)).toBeNull();
    expect(restoreSnapshot({ ...good, cat: 9999 }, r5)).toBeNull();
    expect(restoreSnapshot({ ...good, blocks: good.blocks.slice(1) }, r5)).toBeNull();
    expect(restoreSnapshot({ ...good, history: [[1, 2]] }, r5)).toBeNull();
  });

  it('rejects a snapshot whose cat is already trapped or on an edge', () => {
    const g = createGame(r5, 3);
    const trapped = serializeSnapshot({ ...g, blocks: new Set(board.neighbors[board.catStart]), steps: 6 }, 0, false);
    expect(restoreSnapshot(trapped, r5)).toBeNull();
    const onEdge = serializeSnapshot({ ...g, cat: board.cells.findIndex((_, i) => board.isEdge[i]) }, 0, false);
    expect(restoreSnapshot(onEdge, r5)).toBeNull();
  });
});

function playOne(g: GameState): GameState {
  let cell = -1;
  for (let k = 0; k < board.cells.length; k++) {
    if (!g.blocks.has(k) && k !== g.cat) {
      cell = k;
      break;
    }
  }
  let next = placeBlock(board, g, cell);
  if (next.status === 'playing') next = moveCat(board, next);
  return next;
}
