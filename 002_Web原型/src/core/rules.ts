import type { Board } from './board';
import type { MapConfig } from './maps';
import { CAT_WEIGHTS, SCORE } from './config';

export type GameStatus = 'playing' | 'won' | 'lost';

export interface MoveRecord {
  /** 本回合玩家放置的障碍格下标 */
  blocked: number;
  catFrom: number;
  catTo: number;
}

export interface GameState {
  mapId: string;
  blocks: Set<number>;
  cat: number;
  steps: number;
  undoLeft: number;
  status: GameStatus;
  history: MoveRecord[];
  usedUndo: boolean;
  /** 本局随机种子（用于复现 / 日志） */
  seed: number;
  /** 可序列化的伪随机数状态（mulberry32） */
  rngState: number;
}

export type PlaceCheck = 'ok' | 'cat' | 'block' | 'out';

export interface GameResult {
  win: boolean;
  stars: 0 | 1 | 2 | 3;
  score: number;
}

export interface CatWeights {
  closer: number;
  same: number;
  farther: number;
}

/* ------------------------------------------------------------------ */
/* 伪随机数（mulberry32）：纯函数，状态是一个 32 位整数，可存入快照         */
/* ------------------------------------------------------------------ */

export function mulberryStep(state: number): { value: number; state: number } {
  const s = (state + 0x6d2b79f5) | 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: s };
}

export function createGame(map: MapConfig, seed: number = (Date.now() & 0x7fffffff) ^ 0x5bd1e995): GameState {
  const s = seed | 0;
  return {
    mapId: map.id,
    blocks: new Set<number>(),
    cat: map.board.catStart,
    steps: 0,
    undoLeft: SCORE.undoPerGame,
    status: 'playing',
    history: [],
    usedUndo: false,
    seed: s,
    rngState: s,
  };
}

/* ------------------------------------------------------------------ */
/* BFS 基础                                                             */
/* ------------------------------------------------------------------ */

/**
 * 多源 BFS：每个未封锁格到最近「未封锁边缘格」的最短距离。
 * 被障碍封死的区域为 -1；全部边缘格被封锁时整张图为 -1。
 */
export function edgeDistMap(board: Board, blocks: Set<number>): Int16Array {
  const n = board.cells.length;
  const dist = new Int16Array(n).fill(-1);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    if (board.isEdge[i] && !blocks.has(i)) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const cur = queue[head++];
    const nd = dist[cur] + 1;
    for (const nb of board.neighbors[cur]) {
      if (dist[nb] !== -1 || blocks.has(nb)) continue;
      dist[nb] = nd;
      queue[tail++] = nb;
    }
  }
  return dist;
}

/** 从 start 出发在未封锁格上洪泛得到的连通区域格子数 */
export function floodArea(board: Board, blocks: Set<number>, start: number): number {
  if (blocks.has(start)) return 0;
  const n = board.cells.length;
  const seen = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  seen[start] = 1;
  queue[tail++] = start;
  while (head < tail) {
    const cur = queue[head++];
    for (const nb of board.neighbors[cur]) {
      if (seen[nb] || blocks.has(nb)) continue;
      seen[nb] = 1;
      queue[tail++] = nb;
    }
  }
  return tail;
}

/** 堵死判定：猫当前位置不存在通往任意未封锁边缘格的路径 */
export function isTrapped(board: Board, blocks: Set<number>, cat: number): boolean {
  return edgeDistMap(board, blocks)[cat] === -1;
}

/* ------------------------------------------------------------------ */
/* 玩家操作                                                             */
/* ------------------------------------------------------------------ */

export function checkPlace(board: Board, state: GameState, idx: number): PlaceCheck {
  if (idx < 0 || idx >= board.cells.length) return 'out';
  if (idx === state.cat) return 'cat';
  if (state.blocks.has(idx)) return 'block';
  return 'ok';
}

/** 放置障碍（调用方需先用 checkPlace 校验）。若堵死猫则状态变为 won。 */
export function placeBlock(board: Board, state: GameState, idx: number): GameState {
  const blocks = new Set(state.blocks);
  blocks.add(idx);
  const history: MoveRecord[] = [...state.history, { blocked: idx, catFrom: state.cat, catTo: state.cat }];
  const next: GameState = {
    ...state,
    blocks,
    steps: state.steps + 1,
    history,
  };
  if (isTrapped(board, blocks, next.cat)) next.status = 'won';
  return next;
}

/* ------------------------------------------------------------------ */
/* 猫 AI：带边缘倾向的随机贪心                                            */
/* ------------------------------------------------------------------ */

/**
 * 对每个相邻未封锁格，按它让猫到最近边缘格的距离变化赋权：
 *   更近 → weights.closer；等距 → same；更远 → farther。
 * 用传入的 rand ∈ [0,1) 按权重抽取一个格子。
 * 同一棋盘状态 + 同一随机值 → 结果完全确定。
 */
export function chooseCatMove(
  board: Board,
  blocks: Set<number>,
  cat: number,
  rand: number,
  weights: CatWeights = CAT_WEIGHTS,
): number {
  const dist = edgeDistMap(board, blocks);
  const cur = dist[cat];
  const moves: { nb: number; w: number }[] = [];
  let total = 0;
  for (const nb of board.neighbors[cat]) {
    if (blocks.has(nb)) continue;
    const d = dist[nb];
    let w: number;
    if (d === -1) w = 0;
    else if (d < cur) w = weights.closer;
    else if (d === cur) w = weights.same;
    else w = weights.farther;
    moves.push({ nb, w });
    total += w;
  }
  if (moves.length === 0) return -1;
  if (total <= 0) {
    // 理论上不会发生（无路可走时已被判胜）；兜底：均匀抽取
    return moves[Math.min(moves.length - 1, Math.floor(rand * moves.length))].nb;
  }
  let r = rand * total;
  for (const m of moves) {
    r -= m.w;
    if (r < 0) return m.nb;
  }
  return moves[moves.length - 1].nb;
}

/** 猫移动一步（消耗一次随机数）。到达边缘格则状态变为 lost。 */
export function moveCat(board: Board, state: GameState): GameState {
  if (state.status !== 'playing') return state;
  const roll = mulberryStep(state.rngState);
  const to = chooseCatMove(board, state.blocks, state.cat, roll.value);
  if (to < 0) return state;
  const history = state.history.slice();
  const lastIdx = history.length - 1;
  if (lastIdx >= 0) {
    history[lastIdx] = { ...history[lastIdx], catTo: to };
  }
  return {
    ...state,
    cat: to,
    rngState: roll.state,
    history,
    status: board.isEdge[to] ? 'lost' : 'playing',
  };
}

/* ------------------------------------------------------------------ */
/* 撤销                                                                 */
/* ------------------------------------------------------------------ */

export function canUndo(state: GameState): boolean {
  return state.status === 'playing' && state.undoLeft > 0 && state.history.length > 0;
}

/**
 * 回退上一回合：移除本回合障碍、猫回到移动前的位置、步数 -1。
 * 无惩罚（不影响星级、得分、连胜）。rngState 不回退，不影响玩法。
 */
export function undoMove(state: GameState): GameState {
  if (!canUndo(state)) return state;
  const last = state.history[state.history.length - 1];
  const blocks = new Set(state.blocks);
  blocks.delete(last.blocked);
  return {
    ...state,
    blocks,
    cat: last.catFrom,
    steps: state.steps - 1,
    undoLeft: state.undoLeft - 1,
    history: state.history.slice(0, -1),
    usedUndo: true,
  };
}

/* ------------------------------------------------------------------ */
/* 星级与得分                                                           */
/* ------------------------------------------------------------------ */

export function starsFor(steps: number, refSteps: number): 1 | 2 | 3 {
  if (steps <= refSteps) return 3;
  if (steps <= refSteps * SCORE.star2Factor) return 2;
  return 1;
}

/**
 * 结算：
 * 得分 = 基础分 + max(0, 参考步数 − 实际步数) × 10 + clamp(参考用时 − 实际用时秒, 0, 60) × 1
 * 失败：0 星 0 分。撤销无惩罚。
 */
export function computeResult(state: GameState, map: MapConfig, elapsedSeconds: number): GameResult {
  if (state.status !== 'won') return { win: false, stars: 0, score: 0 };
  const sec = Math.floor(Math.max(0, elapsedSeconds));
  const stepBonus = Math.max(0, map.refSteps - state.steps) * SCORE.stepBonus;
  const timeBonus = Math.min(SCORE.timeBonusCap, Math.max(0, map.refSeconds - sec)) * SCORE.timePerSecond;
  return {
    win: true,
    stars: starsFor(state.steps, map.refSteps),
    score: map.baseScore + stepBonus + timeBonus,
  };
}

/* ------------------------------------------------------------------ */
/* 快照序列化（用于刷新后恢复对局）                                       */
/* ------------------------------------------------------------------ */

export interface Snapshot {
  v: 1;
  mapId: string;
  blocks: number[];
  cat: number;
  steps: number;
  undoLeft: number;
  usedUndo: boolean;
  history: [number, number, number][];
  elapsedMs: number;
  started: boolean;
  seed: number;
  rngState: number;
}

export function serializeSnapshot(state: GameState, elapsedMs: number, started: boolean): Snapshot {
  return {
    v: 1,
    mapId: state.mapId,
    blocks: [...state.blocks],
    cat: state.cat,
    steps: state.steps,
    undoLeft: state.undoLeft,
    usedUndo: state.usedUndo,
    history: state.history.map((h) => [h.blocked, h.catFrom, h.catTo]),
    elapsedMs,
    started,
    seed: state.seed,
    rngState: state.rngState,
  };
}

export interface RestoredGame {
  state: GameState;
  elapsedMs: number;
  started: boolean;
}

/** 校验并还原快照（不可信输入）；非法快照返回 null */
export function restoreSnapshot(raw: unknown, map: MapConfig): RestoredGame | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<Snapshot>;
  const n = map.board.cells.length;
  const isIdx = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < n;
  if (s.v !== 1 || s.mapId !== map.id) return null;
  if (!isIdx(s.cat) || map.board.isEdge[s.cat]) return null;
  if (!Array.isArray(s.blocks) || !s.blocks.every(isIdx)) return null;
  if (!Array.isArray(s.history)) return null;
  const history: MoveRecord[] = [];
  for (const h of s.history) {
    if (!Array.isArray(h) || h.length !== 3 || !h.every(isIdx)) return null;
    history.push({ blocked: h[0], catFrom: h[1], catTo: h[2] });
  }
  const blocks = new Set<number>(s.blocks);
  if (blocks.has(s.cat)) return null;
  if (typeof s.steps !== 'number' || !Number.isInteger(s.steps) || s.steps < 0) return null;
  if (blocks.size !== s.steps) return null;
  if (blocks.size !== history.length) return null;
  const undoLeft = typeof s.undoLeft === 'number' && Number.isFinite(s.undoLeft) ? Math.max(0, Math.min(SCORE.undoPerGame, Math.floor(s.undoLeft))) : SCORE.undoPerGame;
  const elapsedMs = typeof s.elapsedMs === 'number' && Number.isFinite(s.elapsedMs) && s.elapsedMs >= 0 ? s.elapsedMs : 0;
  const state: GameState = {
    mapId: map.id,
    blocks,
    cat: s.cat,
    steps: s.steps,
    undoLeft,
    status: 'playing',
    history,
    usedUndo: Boolean(s.usedUndo),
    seed: typeof s.seed === 'number' && Number.isFinite(s.seed) ? s.seed | 0 : 1,
    rngState: typeof s.rngState === 'number' && Number.isFinite(s.rngState) ? s.rngState | 0 : 1,
  };
  if (isTrapped(map.board, blocks, state.cat)) return null;
  return { state, elapsedMs, started: Boolean(s.started) };
}
