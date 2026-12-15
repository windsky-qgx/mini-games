import { expect, test, type Page } from '@playwright/test';

/** 固定随机源：让每局的猫走位完全确定（与 scripts/find-win.ts 的结果对应） */
const FIXED_RANDOM = 0.025;
const FIXED_NOW = 1700000000000;
/** hex-r5 在种子 1289116467 下的一条 12 步必胜落子序列（离线用模拟策略搜得） */
const WIN_SEQUENCE = [56, 33, 16, 23, 17, 26, 15, 36, 46, 55, 54, 44];

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return errors;
}

async function openFresh(page: Page, opts: { fixedRandom?: number } = {}): Promise<void> {
  if (opts.fixedRandom !== undefined) {
    const rnd = opts.fixedRandom;
    await page.addInitScript(
      ({ r, now }) => {
        Math.random = () => r;
        Date.now = () => now;
      },
      { r: rnd, now: FIXED_NOW },
    );
  }
  await page.goto('/');
  await expect(page.locator('.screen--home')).toBeVisible();
}

async function dismissRules(page: Page): Promise<void> {
  const ok = page.locator('.modal [data-act="ok"]');
  await ok.waitFor({ state: 'visible' });
  await ok.click();
  await expect(page.locator('.modal')).toHaveCount(0);
}

async function enterMap(page: Page, mapId: string): Promise<void> {
  await page.locator('[data-act="start"]').click();
  await expect(page.locator('.screen--maps')).toBeVisible();
  await page.locator(`[data-map="${mapId}"]`).click();
  await expect(page.locator('.screen--game .board')).toBeVisible();
}

/** 等猫走完这一步（输入解锁、撤销按钮重新可用） */
async function expectPlayingAfterTurn(page: Page): Promise<void> {
  await expect(page.locator('[data-act="undo"]')).toBeEnabled({ timeout: 5000 });
}

test('首次进入：规则提示 → 首页 → 地图选择 → 对局，落子、撤销与暂停', async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);

  // 规则提示（首屏）
  await expect(page.locator('.modal-title')).toHaveText('怎么玩');
  await page.screenshot({ path: 'e2e-shots/01-rules.png' });
  await dismissRules(page);

  await expect(page.locator('.home-title')).toHaveText('把猫堵住');
  await expect(page.locator('.streak-pill')).toContainText(/当前连胜\s*0/);
  await page.screenshot({ path: 'e2e-shots/02-home.png' });

  // 规则提示只自动弹一次
  await page.reload();
  await expect(page.locator('.screen--home')).toBeVisible();
  await expect(page.locator('.modal')).toHaveCount(0);

  // 地图选择
  await page.locator('[data-act="start"]').click();
  await expect(page.locator('.topbar-title')).toHaveText('选择地图');
  await expect(page.locator('.map-card')).toHaveCount(4);
  await page.screenshot({ path: 'e2e-shots/03-maps.png' });

  // 进入 hex-r5
  await page.locator('[data-map="hex-r5"]').click();
  await expect(page.locator('.tile')).toHaveCount(91);
  await expect(page.locator('[data-hud="steps"]')).toHaveText('0');
  await expect(page.locator('[data-hud="time"]')).toHaveText('00:00');
  await expect(page.locator('[data-act="undo"]')).toBeDisabled();

  // 对局底部的音效开关：随时可一键静音/恢复，并写入设置
  const soundBtn = page.locator('.game-foot [data-act="sound"]');
  await expect(soundBtn).toHaveAttribute('aria-pressed', 'true');
  await soundBtn.click();
  await expect(soundBtn).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bc.settings') ?? '{}').soundOn)).toBe(false);
  await page.screenshot({ path: 'e2e-shots/04b-game-muted.png' });
  await soundBtn.click();
  await expect(soundBtn).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bc.settings') ?? '{}').soundOn)).toBe(true);
  const catBefore = await page.locator('.board-cat').evaluate((el) => (el as SVGElement).style.transform);

  // 落子：步数 +1，计时开始，猫移动，撤销可用
  await page.locator('.tile[data-idx="56"]').click();
  await expect(page.locator('[data-hud="steps"]')).toHaveText('1');
  await expect(page.locator('.block')).toHaveCount(1);
  await expectPlayingAfterTurn(page);
  const catAfter = await page.locator('.board-cat').evaluate((el) => (el as SVGElement).style.transform);
  expect(catAfter).not.toBe(catBefore);
  await expect(page.locator('[data-hud="time"]')).toHaveText(/00:0[1-9]/, { timeout: 4000 });
  await page.screenshot({ path: 'e2e-shots/04-game.png' });

  // 非法点击（已有障碍的格子）不增加步数
  await page.locator('.tile[data-idx="56"]').click();
  await expect(page.locator('[data-hud="steps"]')).toHaveText('1');

  // 撤销：回退上一回合（障碍移除、猫回到原位、步数 -1、次数用完）
  await page.locator('[data-act="undo"]').click();
  await expect(page.locator('[data-hud="steps"]')).toHaveText('0');
  await expect(page.locator('.block')).toHaveCount(0);
  await expect(page.locator('[data-act="undo"]')).toBeDisabled();
  await expect(page.locator('[data-hud="undo"]')).toHaveText('×0');
  await expect
    .poll(async () => page.locator('.board-cat').evaluate((el) => (el as SVGElement).style.transform))
    .toBe(catBefore);

  // 再走一步，然后暂停：计时冻结、继续后恢复
  await page.locator('.tile[data-idx="33"]').click();
  await expect(page.locator('[data-hud="steps"]')).toHaveText('1');
  // 撤销次数已用完，用「暂停按钮重新可用」判断猫已走完这一步
  await expect(page.locator('[data-act="pause"]')).toBeEnabled({ timeout: 5000 });
  await page.locator('[data-act="pause"]').click();
  await expect(page.locator('.modal-title')).toHaveText('游戏暂停');
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'e2e-shots/05-pause.png' });
  const frozen = await page.locator('[data-hud="time"]').textContent();
  await page.waitForTimeout(1400);
  await expect(page.locator('[data-hud="time"]')).toHaveText(frozen ?? '');
  await page.locator('[data-pact="resume"]').click();
  await expect(page.locator('.modal')).toHaveCount(0);
  await expect(page.locator('[data-hud="time"]')).not.toHaveText(frozen ?? '', { timeout: 4000 });

  // Esc 暂停 / Esc 继续
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal-title')).toHaveText('游戏暂停');
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal')).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('胜负闭环（固定随机种子）：通关 → 胜利结算/星级/连胜/记录/日志 → 再来一局 → 失败清零', async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page, { fixedRandom: FIXED_RANDOM });
  await dismissRules(page);
  await enterMap(page, 'hex-r5');

  let step = 0;
  for (let i = 0; i < WIN_SEQUENCE.length; i++) {
    step++;
    await page.locator(`.tile[data-idx="${WIN_SEQUENCE[i]}"]`).click();
    await expect(page.locator('[data-hud="steps"]')).toHaveText(String(step));
    if (i < WIN_SEQUENCE.length - 1) await expectPlayingAfterTurn(page);
  }

  // 胜利结算：12 步 ≤ 参考步数 14 → 3 星；得分 = 200 + (14−12)×10 + 用时奖励 60 = 280
  await expect(page.locator('.screen--result.is-win')).toBeVisible({ timeout: 8000 });
  await expect(page.locator('.result-title')).toHaveText('你堵住猫啦！');
  await expect(page.locator('.result-star.is-on')).toHaveCount(3);
  await expect(page.locator('.result-stats')).toContainText('12');
  await expect(page.locator('.result-stats')).toContainText('280');
  await expect(page.locator('.result-badge')).toContainText('新纪录');
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'e2e-shots/06-result-win.png' });

  const store = await page.evaluate(() => ({
    records: JSON.parse(localStorage.getItem('bc.records') ?? '{}') as Record<string, unknown>,
    streak: JSON.parse(localStorage.getItem('bc.streak') ?? '{}') as Record<string, unknown>,
    snapshot: localStorage.getItem('bc.snapshot'),
    logs: JSON.parse(localStorage.getItem('bc.logs') ?? '[]') as Array<{ e: string; [k: string]: unknown }>,
  }));
  expect(store.records['hex-r5']).toEqual({ bestStars: 3, bestSteps: 12, bestScore: 280 });
  expect(store.streak).toEqual({ current: 1, best: 1 });
  expect(store.snapshot).toBeNull();
  const ends = store.logs.filter((l) => l.e === 'game_end');
  expect(ends).toHaveLength(1);
  expect(ends[0]).toMatchObject({ mapId: 'hex-r5', result: 'win', steps: 12, stars: 3, score: 280, streak: 1 });
  expect(store.logs.filter((l) => l.e === 'move_place')).toHaveLength(12);
  expect(store.logs.filter((l) => l.e === 'cat_move')).toHaveLength(11);

  // 再来一局：重置为 0 步、撤销 ×1
  await page.locator('[data-act="again"]').click();
  await expect(page.locator('.screen--game')).toBeVisible();
  await expect(page.locator('[data-hud="steps"]')).toHaveText('0');
  await expect(page.locator('[data-hud="undo"]')).toHaveText('×1');

  // 随便点远处的空格，等猫逃到边缘 → 失败
  let clicks = 0;
  for (let k = 0; k < 300 && clicks < 45; k++) {
    if (await page.locator('.screen--result').isVisible().catch(() => false)) break;
    const idx = (k * 7 + 3) % 91;
    if ((await page.locator(`.block[data-block-idx="${idx}"]`).count()) > 0) continue;
    if ((await page.locator('.board').getAttribute('data-cat')) === String(idx)) continue;
    await page.locator(`.tile[data-idx="${idx}"]`).click();
    clicks++;
    await page.waitForTimeout(520);
  }
  await expect(page.locator('.screen--result.is-lose')).toBeVisible({ timeout: 8000 });
  await expect(page.locator('.result-title')).toHaveText('猫逃跑了…');
  await expect(page.locator('.rstat').filter({ hasText: '得分' })).toContainText('0');
  await expect(page.locator('.rstat').filter({ hasText: '当前连胜' })).toContainText('0');
  await expect(page.locator('.result-sub')).toContainText('连胜清零');
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'e2e-shots/07-result-lose.png' });

  const streakAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('bc.streak') ?? '{}') as Record<string, unknown>);
  expect(streakAfter).toEqual({ current: 0, best: 1 });

  // 返回首页：展示清零后的连胜；地图卡片展示最佳记录
  await page.locator('[data-act="home"]').click();
  await expect(page.locator('.streak-pill')).toContainText(/当前连胜\s*0/);
  await expect(page.locator('.streak-pill')).toContainText(/最高连胜\s*1/);
  await page.locator('[data-act="start"]').click();
  await expect(page.locator('.map-card[data-map="hex-r5"]')).toContainText('12 步 · 280 分');

  expect(errors).toEqual([]);
});

test('4 张地图均可开局，格数正确，棋盘完整落在视口内，放弃按失败处理', async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await dismissRules(page);
  await page.locator('[data-act="start"]').click();
  await expect(page.locator('.screen--maps')).toBeVisible();
  await expect(page.locator('.map-card')).toHaveCount(4);
  await expect(page.locator('[data-map="hex-r6"], [data-map="hex-r7"]')).toHaveCount(0);

  const expected: Array<[string, number]> = [
    ['hex-r5', 91],
    ['heart', 95],
    ['star', 97],
    ['cat-head', 101],
  ];
  for (const [id, count] of expected) {
    await page.locator(`[data-map="${id}"]`).click();
    await expect(page.locator('.tile')).toHaveCount(count);

    // 棋盘完整可见、无横向滚动
    const box = await page.locator('.board').boundingBox();
    expect(box, id).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.y).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(391);
    expect(box!.y + box!.height).toBeLessThanOrEqual(845);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, id).toBeLessThanOrEqual(1);

    // 落子生效（挑一个不是猫的格子）
    const catIdx = Number(await page.locator('.board').getAttribute('data-cat'));
    const pick = catIdx === 0 ? 1 : 0;
    await page.locator(`.tile[data-idx="${pick}"]`).click();
    await expect(page.locator('[data-hud="steps"]')).toHaveText('1');
    await expectPlayingAfterTurn(page);

    // 暂停 → 返回地图选择（二次确认）
    await page.locator('[data-act="pause"]').click();
    await page.locator('[data-pact="leave"]').click();
    await expect(page.locator('[data-cact="ok"]')).toBeVisible();
    await page.locator('[data-cact="ok"]').click();
    await expect(page.locator('.screen--maps')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('刷新后继续上一局：快照恢复棋盘、步数、猫位置、撤销次数并继续计时', async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await dismissRules(page);
  await enterMap(page, 'hex-r5');

  await page.locator('.tile[data-idx="0"]').click();
  await expect(page.locator('[data-hud="steps"]')).toHaveText('1');
  await expectPlayingAfterTurn(page);
  await page.locator('.tile[data-idx="1"]').click();
  await expect(page.locator('[data-hud="steps"]')).toHaveText('2');
  await expectPlayingAfterTurn(page);
  await expect(page.locator('[data-hud="time"]')).toHaveText(/00:0[1-9]/, { timeout: 4000 });
  const catPos = await page.locator('.board').getAttribute('data-cat');

  await page.reload();
  await expect(page.locator('.screen--home')).toBeVisible();
  const resume = page.locator('.screen--home [data-act="resume"]');
  await expect(resume).toContainText('继续上一局');
  await expect(resume).toContainText('六边形·小');
  await resume.click();

  await expect(page.locator('.screen--game')).toBeVisible();
  await expect(page.locator('[data-hud="steps"]')).toHaveText('2');
  await expect(page.locator('.block')).toHaveCount(2);
  await expect(page.locator('.board')).toHaveAttribute('data-cat', catPos ?? '');
  await expect(page.locator('[data-hud="undo"]')).toHaveText('×1');
  await expect(page.locator('[data-act="undo"]')).toBeEnabled();

  // 恢复后计时接着走
  const t0 = await page.locator('[data-hud="time"]').textContent();
  await expect(page.locator('[data-hud="time"]')).not.toHaveText(t0 ?? '', { timeout: 4000 });

  // 刷新后也可以从地图选择页继续
  await page.reload();
  await page.locator('[data-act="start"]').click();
  await expect(page.locator('.resume-strip')).toContainText('继续上一局');
  await page.locator('.resume-strip').click();
  await expect(page.locator('[data-hud="steps"]')).toHaveText('2');

  expect(errors).toEqual([]);
});

test('设置：音效开关持久化、导出日志 JSON、清空本地数据', async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await dismissRules(page);

  // 先产生一些日志：落 1 子，再暂停放弃
  await enterMap(page, 'hex-r5');
  await page.locator('.tile[data-idx="0"]').click();
  await expect(page.locator('[data-hud="steps"]')).toHaveText('1');
  await expectPlayingAfterTurn(page);
  await page.locator('[data-act="pause"]').click();
  await page.locator('[data-pact="leave"]').click();
  await page.locator('[data-cact="ok"]').click();
  await expect(page.locator('.screen--maps')).toBeVisible();
  await page.locator('[data-act="back"]').click();
  await expect(page.locator('.screen--home')).toBeVisible();

  // 设置：音效开关
  await page.locator('[data-act="settings"]').click();
  await expect(page.locator('.topbar-title')).toHaveText('设置');
  const sound = page.locator('[data-act="sound"]');
  await expect(sound).toHaveAttribute('aria-checked', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-checked', 'false');
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'e2e-shots/08-settings.png' });

  await page.reload();
  await page.locator('[data-act="settings"]').click();
  await expect(page.locator('[data-act="sound"]')).toHaveAttribute('aria-checked', 'false');
  await page.locator('[data-act="sound"]').click();
  await expect(page.locator('[data-act="sound"]')).toHaveAttribute('aria-checked', 'true');

  // 导出日志
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-act="export"]').click()]);
  expect(download.suggestedFilename()).toMatch(/^blockcat-logs-\d{8}-\d{4}\.json$/);
  const fs = await import('node:fs/promises');
  const filePath = await download.path();
  const content = JSON.parse(await fs.readFile(filePath, 'utf-8')) as Array<{ e: string }>;
  const names = content.map((l) => l.e);
  expect(names).toContain('session_start');
  expect(names).toContain('move_place');
  expect(names).toContain('cat_move');
  expect(names).toContain('game_abandon');
  await expect(page.locator('.toast')).toContainText('已导出');

  // 清空本地数据
  await page.locator('[data-act="clear"]').click();
  await expect(page.locator('[data-cact="ok"]')).toBeVisible();
  await page.locator('[data-cact="ok"]').click();
  await expect(page.locator('.toast')).toContainText('已清空');
  const after = await page.evaluate(() => ({
    records: localStorage.getItem('bc.records'),
    streak: localStorage.getItem('bc.streak'),
    settings: localStorage.getItem('bc.settings'),
    snapshot: localStorage.getItem('bc.snapshot'),
    logs: JSON.parse(localStorage.getItem('bc.logs') ?? '[]') as Array<{ e: string }>,
  }));
  expect(after.records).toBeNull();
  expect(after.streak).toBeNull();
  expect(after.settings).toBeNull();
  expect(after.snapshot).toBeNull();
  expect(after.logs.map((l) => l.e)).toEqual(['data_clear']);

  // 回到首页：规则提示重新出现
  await page.locator('[data-act="back"]').click();
  await expect(page.locator('.modal-title')).toHaveText('怎么玩');
  await dismissRules(page);
  await expect(page.locator('.streak-pill')).toContainText(/当前连胜\s*0/);

  expect(errors).toEqual([]);
});

test('键盘操作：方向键移动光标、空格落子、Z 撤销、Esc 暂停', async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await dismissRules(page);
  await enterMap(page, 'hex-r5');

  await expect(page.locator('.board-cursor')).toHaveCSS('opacity', '0');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.board-cursor')).toHaveCSS('opacity', '1');
  await page.keyboard.press(' ');
  await expect(page.locator('[data-hud="steps"]')).toHaveText('1');
  await expect(page.locator('.block')).toHaveCount(1);
  await expectPlayingAfterTurn(page);

  await page.keyboard.press('z');
  await expect(page.locator('[data-hud="steps"]')).toHaveText('0');
  await expect(page.locator('.block')).toHaveCount(0);
  await expect(page.locator('[data-hud="undo"]')).toHaveText('×0');

  await page.keyboard.press('Escape');
  await expect(page.locator('.modal-title')).toHaveText('游戏暂停');
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal')).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('响应式：360×640 / 768×1024 / 1440×900 无横向滚动、棋盘完整可见', async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await dismissRules(page);

  const viewports = [
    { width: 360, height: 640, name: 'se' },
    { width: 768, height: 1024, name: 'tablet' },
    { width: 1440, height: 900, name: 'desktop' },
  ];
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');
    await expect(page.locator('.screen--home')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), vp.name).toBeLessThanOrEqual(1);
    await page.waitForTimeout(350);
    await page.screenshot({ path: `e2e-shots/10-home-${vp.name}.png` });

    await page.locator('[data-act="start"]').click();
    await expect(page.locator('.screen--maps')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), vp.name).toBeLessThanOrEqual(1);
    await page.waitForTimeout(350);
    await page.screenshot({ path: `e2e-shots/11-maps-${vp.name}.png` });

    await page.locator('[data-map="heart"]').click();
    await expect(page.locator('.tile')).toHaveCount(95);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), vp.name).toBeLessThanOrEqual(1);
    const box = await page.locator('.board').boundingBox();
    expect(box, vp.name).not.toBeNull();
    expect(box!.x, vp.name).toBeGreaterThanOrEqual(-1);
    expect(box!.y, vp.name).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width, vp.name).toBeLessThanOrEqual(vp.width + 1);
    expect(box!.y + box!.height, vp.name).toBeLessThanOrEqual(vp.height + 1);
    await page.waitForTimeout(450);
    await page.screenshot({ path: `e2e-shots/12-game-${vp.name}.png` });
  }
  expect(errors).toEqual([]);
});
