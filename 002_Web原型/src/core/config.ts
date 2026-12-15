/** 计分、AI 与对局常量（全部集中于此，便于调优） */
export const SCORE = {
  /** 每少于参考步数 1 步的奖励分 */
  stepBonus: 10,
  /** 用时奖励封顶（分） */
  timeBonusCap: 60,
  /** 每快 1 秒的奖励分 */
  timePerSecond: 1,
  /** 2 星允许的步数倍率（相对参考步数） */
  star2Factor: 1.3,
  /** 参考用时(秒) = 参考步数 × 该系数 */
  secondsPerRefStep: 6,
  /** 开局可用的撤销次数 */
  undoPerGame: 1,
} as const;

/**
 * 猫的走法权重（按「这一步让猫离边缘更近 / 等距 / 更远」划分）。
 * 猫是带边缘倾向的随机贪心：大概率朝出口走，偶尔走神或退一步。
 *
 * 重要背景（离线实验结论）：如果猫每回合都走"完美最短路"，玩家每回合只能放 1 格，
 * 猫在距离 1 处总有 ≥2 个边缘出口，数学上玩家永远围不住（模拟胜率 0%）。
 * 因此采用 6:3:1 的加权随机（权重由 scripts/simulate.ts 校准），并用可存档的
 * 种子随机数保证「同地图 + 同种子 + 同操作序列」结果可复现。
 */
export const CAT_WEIGHTS = {
  closer: 6,
  same: 3,
  farther: 1,
} as const;

export const APP_VERSION = '1.0.0';
