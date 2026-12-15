/** 离线搜索：找一个固定 Math.random 值（Date.now 固定），使 hex-r5 在该种子下按模拟策略可以获胜，供 E2E 使用 */
import { getMap } from '../src/core/maps';
import { CAT_WEIGHTS } from '../src/core/config';
import { createGame, edgeDistMap, floodArea, placeBlock, moveCat } from '../src/core/rules';

const map = getMap('hex-r5')!;
const board = map.board;
const FIXED_NOW = 1700000000000;

function candidates(blocks: Set<number>, cat: number): number[] {
  const n = board.cells.length;
  const dg = new Int8Array(n).fill(-1);
  const q: number[] = [cat]; dg[cat] = 0;
  const cands: number[] = []; const inC = new Uint8Array(n);
  for (let h = 0; h < q.length; h++) {
    const cur = q[h];
    for (const nb of board.neighbors[cur]) {
      if (dg[nb] !== -1 || blocks.has(nb)) continue;
      dg[nb] = dg[cur] + 1; q.push(nb);
      if (dg[nb] <= 3) { cands.push(nb); inC[nb] = 1; }
    }
  }
  for (const c of cands.slice()) for (const nb of board.neighbors[c]) {
    if (nb === cat || blocks.has(nb) || inC[nb] || dg[nb] > 4) continue;
    inC[nb] = 1; cands.push(nb);
  }
  return cands;
}

function move(state: ReturnType<typeof createGame>): number {
  let best = -1, bestScore = Infinity, bestDist = -1;
  for (const c of candidates(state.blocks, state.cat)) {
    const nb = new Set(state.blocks); nb.add(c);
    const d = edgeDistMap(board, nb);
    if (d[state.cat] === -1) return c;
    const cur = d[state.cat];
    let wsum = 0, aSum = 0, dSum = 0;
    for (const m of board.neighbors[state.cat]) {
      if (nb.has(m)) continue;
      const w = d[m] < cur ? CAT_WEIGHTS.closer : d[m] === cur ? CAT_WEIGHTS.same : CAT_WEIGHTS.farther;
      wsum += w; aSum += floodArea(board, nb, m) * w; dSum += d[m] * w;
    }
    const score = (aSum / wsum) * 0.7 + floodArea(board, nb, state.cat) * 0.3;
    if (score < bestScore - 1e-9 || (Math.abs(score - bestScore) < 1e-9 && dSum / wsum > bestDist)) { bestScore = score; bestDist = dSum / wsum; best = c; }
  }
  return best;
}

for (let i = 1; i < 200; i++) {
  const rnd = Number((i / 200).toFixed(4));
  const seed = ((Math.floor(rnd * 0x7fffffff) ^ (FIXED_NOW & 0x7fffffff)) | 0);
  let s = createGame(map, seed);
  const seq: number[] = [];
  while (s.status === 'playing' && seq.length < 120) {
    const c = move(s);
    seq.push(c);
    s = placeBlock(board, s, c);
    if (s.status === 'won') break;
    s = moveCat(board, s);
  }
  if (s.status === 'won') {
    console.log(JSON.stringify({ fixedRandom: rnd, fixedNow: FIXED_NOW, seed, steps: seq.length, sequence: seq }));
    break;
  }
}
