/**
 * 离线模拟：为每张地图估算「参考步数 / 参考用时 / 胜率 / 难度标签」。
 *
 * 运行：npm run simulate              （默认每图 1000 局）
 *       npm run simulate -- 5000      （自定义局数）
 *
 * 猫：与游戏一致 —— 带边缘倾向的随机贪心（权重见 CAT_WEIGHTS），
 *     随机数种子按局号固定，结果可复现。
 * 玩家（模拟策略）：每回合在猫周围 3~4 步内的空格里，选「落子并让猫走完一步后，
 *     猫的可达区域最小（按猫的走位权重取期望）；平局选猫离边缘更远」的格子；
 *     能直接堵死则直接堵死。
 *
 * 2026-12-15 基准结果（每图 2000 局）：
 *   hex-r5   胜率 23.1%  P25/P50/P75 = 12/14/18 → refSteps 14
 *   hex-r6   胜率 33.5%  P25/P50/P75 = 12/15/19 → refSteps 15
 *   hex-r7   胜率 43.7%  P25/P50/P75 = 13/16/21 → refSteps 16
 *   heart    胜率 24.9%  P25/P50/P75 = 13/16/19 → refSteps 16
 *   star     胜率 20.8%  P25/P50/P75 = 13/16/20 → refSteps 16
 *   cat-head 胜率 22.3%  P25/P50/P75 = 12/14/19 → refSteps 14
 */
import { MAPS, validateMap, type MapConfig } from '../src/core/maps';
import { CAT_WEIGHTS, SCORE } from '../src/core/config';
import { chooseCatMove, edgeDistMap, floodArea, mulberryStep } from '../src/core/rules';

const argGames = process.argv.slice(2).find((a) => /^\d+$/.test(a));
const GAMES = argGames ? Number(argGames) : 1000;
const BASE_SEED = 20261215;

/** 玩家候选：猫在图距离 3 步内的空格，外加这些格子周围 1 步内的空格（图距离 ≤ 4） */
function playerCandidates(board: MapConfig['board'], blocks: Set<number>, cat: number): number[] {
  const n = board.cells.length;
  const dg = new Int8Array(n).fill(-1);
  const queue: number[] = [cat];
  dg[cat] = 0;
  const cands: number[] = [];
  const inCands = new Uint8Array(n);
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const nb of board.neighbors[cur]) {
      if (dg[nb] !== -1 || blocks.has(nb)) continue;
      dg[nb] = dg[cur] + 1;
      queue.push(nb);
      if (dg[nb] <= 3) {
        cands.push(nb);
        inCands[nb] = 1;
      }
    }
  }
  for (const c of cands.slice()) {
    for (const nb of board.neighbors[c]) {
      if (nb === cat || blocks.has(nb) || inCands[nb] || dg[nb] > 4) continue;
      inCands[nb] = 1;
      cands.push(nb);
    }
  }
  return cands;
}

function choosePlayerMove(board: MapConfig['board'], blocks: Set<number>, cat: number): number {
  const cands = playerCandidates(board, blocks, cat);
  let best = -1;
  let bestScoreArea = Infinity;
  let bestExpDist = -1;
  for (const c of cands) {
    const nb = new Set(blocks);
    nb.add(c);
    const d = edgeDistMap(board, nb);
    if (d[cat] === -1) return c; // 直接堵死
    const cur = d[cat];
    let wsum = 0;
    let areaSum = 0;
    let distSum = 0;
    for (const m of board.neighbors[cat]) {
      if (nb.has(m)) continue;
      const w = d[m] < cur ? CAT_WEIGHTS.closer : d[m] === cur ? CAT_WEIGHTS.same : CAT_WEIGHTS.farther;
      wsum += w;
      areaSum += floodArea(board, nb, m) * w;
      distSum += d[m] * w;
    }
    if (wsum === 0) return c;
    const expArea = areaSum / wsum;
    const expDist = distSum / wsum;
    const areaNow = floodArea(board, nb, cat);
    const scoreArea = expArea * 0.7 + areaNow * 0.3;
    if (scoreArea < bestScoreArea - 1e-9 || (Math.abs(scoreArea - bestScoreArea) < 1e-9 && expDist > bestExpDist)) {
      bestScoreArea = scoreArea;
      bestExpDist = expDist;
      best = c;
    }
  }
  return best;
}

interface Outcome {
  win: boolean;
  steps: number;
}

function simulateGame(map: MapConfig, seed: number): Outcome {
  const board = map.board;
  const blocks = new Set<number>();
  let cat = board.catStart;
  let rngState = seed | 0;
  let steps = 0;
  for (;;) {
    const move = choosePlayerMove(board, blocks, cat);
    if (move < 0) return { win: false, steps };
    blocks.add(move);
    steps++;
    if (edgeDistMap(board, blocks)[cat] === -1) return { win: true, steps };
    const roll = mulberryStep(rngState);
    rngState = roll.state;
    const to = chooseCatMove(board, blocks, cat, roll.value);
    if (to < 0) return { win: true, steps };
    cat = to;
    if (board.isEdge[cat]) return { win: false, steps };
    if (steps > 400) return { win: false, steps };
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx];
}

interface Report {
  id: string;
  name: string;
  cells: number;
  games: number;
  winRate: number;
  p25: number;
  p50: number;
  p75: number;
  recommendedRefSteps: number;
  recommendedRefSeconds: number;
  stars: { s3: number; s2: number; s1: number };
}

const reports: Report[] = [];
const tAll = performance.now();

for (const map of MAPS) {
  const errs = validateMap(map);
  if (errs.length) {
    console.error(`[${map.id}] invalid map:`, errs);
    process.exitCode = 1;
    continue;
  }
  const t0 = performance.now();
  const winSteps: number[] = [];
  let wins = 0;
  for (let g = 0; g < GAMES; g++) {
    const r = simulateGame(map, BASE_SEED + g * 2654435761);
    if (r.win) {
      wins++;
      winSteps.push(r.steps);
    }
  }
  winSteps.sort((a, b) => a - b);
  const p50 = percentile(winSteps, 0.5);
  const refSteps = Math.max(1, Math.round(p50));
  const starCounts = { 3: 0, 2: 0, 1: 0 };
  for (const s of winSteps) {
    const stars = s <= refSteps ? 3 : s <= refSteps * SCORE.star2Factor ? 2 : 1;
    starCounts[stars]++;
  }
  const report: Report = {
    id: map.id,
    name: map.name,
    cells: map.board.cells.length,
    games: GAMES,
    winRate: wins / GAMES,
    p25: percentile(winSteps, 0.25),
    p50,
    p75: percentile(winSteps, 0.75),
    recommendedRefSteps: refSteps,
    recommendedRefSeconds: refSteps * SCORE.secondsPerRefStep,
    stars: {
      s3: wins ? starCounts[3] / wins : 0,
      s2: wins ? starCounts[2] / wins : 0,
      s1: wins ? starCounts[1] / wins : 0,
    },
  };
  reports.push(report);
  console.log(
    `${map.id.padEnd(9)} ${String(report.cells).padStart(3)}格  ` +
      `胜率 ${(report.winRate * 100).toFixed(1).padStart(5)}%  ` +
      `胜利步数 P25/P50/P75 = ${report.p25}/${report.p50}/${report.p75}  ` +
      `→ refSteps=${report.recommendedRefSteps} refSeconds=${report.recommendedRefSeconds}  ` +
      `3★${(report.stars.s3 * 100).toFixed(0)}%/2★${(report.stars.s2 * 100).toFixed(0)}%/1★${(report.stars.s1 * 100).toFixed(0)}%  ` +
      `(${Math.round(performance.now() - t0)}ms)`,
  );
}

console.log(`\n总计 ${Math.round(performance.now() - tAll)}ms`);
console.log('\nJSON:');
console.log(JSON.stringify(reports, null, 2));
