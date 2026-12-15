import { APP_VERSION } from '../core/config';
import { MAPS, getMap, type MapConfig } from '../core/maps';
import { restoreSnapshot, type Snapshot } from '../core/rules';
import { heroCatSvg } from './catArt';
import { thumbSvg } from './boardSvg';
import { icon, starIcon, starRating } from './icons';
import { exportLogs, logEvent } from './logs';
import { Sfx } from './audio';
import {
  clearAllData,
  clearSnapshot,
  loadRecords,
  loadSettings,
  loadSnapshotRaw,
  loadStreak,
  saveRecords,
  saveSettings,
  saveSnapshotRaw,
  saveStreak,
  type Records,
  type Settings,
  type Streak,
} from './storage';
import { GameScreen, type GameHost, type ModalHandle, type RestoredInit, type ResultData } from './game';
import { escapeHtml, formatTime } from './util';

type ScreenName = 'home' | 'maps' | 'game' | 'result' | 'settings';

interface ValidSnapshot {
  map: MapConfig;
  restored: RestoredInit;
}

const DIFF_CLASS: Record<string, string> = { 入门: 'easy', 进阶: 'mid', 挑战: 'hard' };

/* ------------------------------------------------------------------ */
/* 规则提示的小插图（56×56 内联 SVG）                                    */
/* ------------------------------------------------------------------ */

function hexPts(cx: number, cy: number, r: number): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI / 180) * (60 * i - 90);
    out += `${(cx + Math.cos(ang) * r).toFixed(1)},${(cy + Math.sin(ang) * r).toFixed(1)} `;
  }
  return out.trim();
}

function rulePicto(n: number): string {
  const hex = (cx: number, cy: number, r: number, cls: string): string =>
    `<polygon class="${cls}" points="${hexPts(cx, cy, r)}"/>`;
  const bush = (cx: number, cy: number, s: number): string =>
    `<g transform="translate(${cx} ${cy}) scale(${s})"><circle cx="-4" cy="3" r="4" fill="#3F9B5B" stroke="#1F4F2C" stroke-width="1.6"/><circle cx="4" cy="3" r="4" fill="#3F9B5B" stroke="#1F4F2C" stroke-width="1.6"/><circle cx="0" cy="-1" r="5" fill="#4CAF68" stroke="#1F4F2C" stroke-width="1.6"/></g>`;
  const cat = (cx: number, cy: number): string =>
    `<g transform="translate(${cx} ${cy})"><path d="M-6 -3 L-6.5 -11 L-2 -7 Z M6 -3 L6.5 -11 L2 -7 Z" fill="#F5A04F" stroke="#6E3E1E" stroke-width="1.3" stroke-linejoin="round"/><circle cx="0" cy="0" r="7" fill="#F5A04F" stroke="#6E3E1E" stroke-width="1.3"/><circle cx="-2.6" cy="-0.6" r="1.1" fill="#3B2717"/><circle cx="2.6" cy="-0.6" r="1.1" fill="#3B2717"/><path d="M-1.4 2.6 Q0 1.6 1.4 2.6 Q0 4.2 -1.4 2.6 Z" fill="#E8776A"/></g>`;
  switch (n) {
    case 0:
      return `<svg viewBox="0 0 56 56" class="rule-svg" aria-hidden="true">${hex(28, 28, 22, 'p-tile')}${bush(28, 30, 1.7)}</svg>`;
    case 1:
      return `<svg viewBox="0 0 56 56" class="rule-svg" aria-hidden="true">${hex(15, 28, 11, 'p-tile')}${bush(15, 29, 0.85)}<path d="M28 28 h10 M33 23 l6 5 -6 5" fill="none" stroke="#26331F" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>${cat(49, 28)}</svg>`;
    case 2:
      return `<svg viewBox="0 0 56 56" class="rule-svg" aria-hidden="true">${(
        [
          [28, 8],
          [45, 17.5],
          [45, 38.5],
          [28, 48],
          [11, 38.5],
          [11, 17.5],
        ] as const
      )
        .map(([x, y]) => bush(x, y, 0.72))
        .join('')}${cat(28, 28)}</svg>`;
    default:
      return `<svg viewBox="0 0 56 56" class="rule-svg" aria-hidden="true">${hex(20, 28, 15, 'p-tile')}${hex(41, 28, 13, 'p-edge')}${cat(41, 28)}<path d="M50 10 l4 -4 M53 28 h2 M50 46 l4 4" fill="none" stroke="#E2543F" stroke-width="2.4" stroke-linecap="round"/></svg>`;
  }
}

/* ------------------------------------------------------------------ */
/* App：屏幕路由、弹窗、记录与设置                                       */
/* ------------------------------------------------------------------ */

export class App implements GameHost {
  readonly sfx = new Sfx();
  settings: Settings;
  records: Records;
  streak: Streak;
  private readonly root: HTMLElement;
  private readonly modalRoot: HTMLElement;
  private readonly liveEl: HTMLElement;
  private modal: { backdrop: HTMLElement; onDismiss?: () => void } | null = null;
  private game: GameScreen | null = null;
  private screen: ScreenName = 'home';

  constructor(root: HTMLElement, modalRoot: HTMLElement, liveEl: HTMLElement) {
    this.root = root;
    this.modalRoot = modalRoot;
    this.liveEl = liveEl;
    this.settings = loadSettings();
    this.records = loadRecords();
    this.streak = loadStreak();
    this.sfx.setEnabled(this.settings.soundOn);

    document.addEventListener('keydown', (e) => this.onKeyDown(e));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.game?.onHidden();
    });

    logEvent('session_start', { ua: navigator.userAgent, viewport: `${window.innerWidth}x${window.innerHeight}` });
    this.showHome();
  }

  /* ---------------- GameHost ---------------- */

  announce(msg: string): void {
    this.liveEl.textContent = '';
    window.setTimeout(() => {
      this.liveEl.textContent = msg;
    }, 30);
  }

  openModal(html: string, opts?: { onDismiss?: () => void }): ModalHandle {
    this.closeModal();
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = html;
    this.modalRoot.appendChild(backdrop);
    const entry = { backdrop, onDismiss: opts?.onDismiss };
    this.modal = entry;
    requestAnimationFrame(() => {
      const target =
        backdrop.querySelector<HTMLElement>('[data-autofocus]') ?? backdrop.querySelector<HTMLElement>('button');
      target?.focus();
    });
    return {
      el: backdrop,
      close: () => {
        if (this.modal === entry) this.closeModal();
      },
    };
  }

  confirm(title: string, message: string, confirmLabel: string, danger = false): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (v: boolean): void => {
        if (settled) return;
        settled = true;
        this.closeModal();
        resolve(v);
      };
      const m = this.openModal(
        `<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
          <h2 class="modal-title" id="confirm-title">${escapeHtml(title)}</h2>
          <p class="modal-sub">${escapeHtml(message)}</p>
          <div class="modal-actions modal-actions--row">
            <button class="btn btn-ghost" type="button" data-cact="cancel" data-autofocus>取消</button>
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-cact="ok">${escapeHtml(confirmLabel)}</button>
          </div>
        </div>`,
        { onDismiss: () => done(false) },
      );
      m.el.querySelector('[data-cact="cancel"]')?.addEventListener('click', () => done(false));
      m.el.querySelector('[data-cact="ok"]')?.addEventListener('click', () => done(true));
    });
  }

  showMaps(): void {
    this.destroyGame();
    this.closeModal();
    this.screen = 'maps';
    const snap = this.getValidSnapshot();
    const cards = MAPS.map((m) => {
      const rec = this.records[m.id];
      const hasRec = rec && typeof rec.bestSteps === 'number';
      const recHtml = hasRec
        ? `<span class="map-rec">${starRating(rec.bestStars, 13)}<span class="map-rec-text">${rec.bestSteps} 步 · ${rec.bestScore} 分</span></span>`
        : `<span class="map-rec map-rec--empty">暂无记录</span>`;
      return `<button class="map-card" type="button" data-map="${m.id}" aria-label="${escapeHtml(m.name)}，${m.board.cells.length} 格，${m.difficultyLabel}${hasRec ? `，最佳 ${rec.bestSteps} 步` : '，暂无记录'}">
        <span class="map-thumb-wrap">${thumbSvg(m.board)}</span>
        <span class="map-name">${escapeHtml(m.name)}</span>
        <span class="map-meta">${m.board.cells.length} 格 · <span class="map-diff map-diff--${DIFF_CLASS[m.difficultyLabel] ?? 'mid'}">${escapeHtml(m.difficultyLabel)}</span></span>
        ${recHtml}
      </button>`;
    }).join('');
    this.root.innerHTML = `<section class="screen screen--maps">
      <header class="topbar">
        <button class="icon-btn" type="button" data-act="back" aria-label="返回首页">${icon('back', 22)}</button>
        <h1 class="topbar-title">选择地图</h1>
        <span class="topbar-side" aria-hidden="true"></span>
      </header>
      ${
        snap
          ? `<button class="btn btn-soft btn-block resume-strip" type="button" data-act="resume">${icon('refresh', 18)} 继续上一局 · ${escapeHtml(snap.map.name)} · ${snap.restored.state.steps} 步</button>`
          : ''
      }
      <div class="map-grid">${cards}</div>
      <p class="maps-foot">当前连胜 <strong>${this.streak.current}</strong> <span aria-hidden="true">·</span> 最高连胜 <strong>${this.streak.best}</strong></p>
    </section>`;

    this.root.querySelector('[data-act="back"]')?.addEventListener('click', () => {
      this.sfx.play('click');
      this.showHome();
    });
    this.root.querySelector('[data-act="resume"]')?.addEventListener('click', () => {
      this.sfx.unlock();
      this.sfx.play('click');
      this.resumeSnapshot();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.map;
        if (!id) return;
        this.sfx.unlock();
        this.sfx.play('click');
        this.startGame(id);
      });
    });
  }

  showResult(data: ResultData): void {
    this.destroyGame();
    this.closeModal();
    this.screen = 'result';
    const map = getMap(data.mapId);
    const win = data.win;
    const starsHtml = win
      ? `<div class="result-stars" role="img" aria-label="${data.stars} 星">${[0, 1, 2]
          .map(
            (i) =>
              `<span class="result-star${i < data.stars ? ' is-on' : ''}" style="animation-delay:${180 + i * 140}ms">${starIcon(i < data.stars, 40)}</span>`,
          )
          .join('')}</div>`
      : '';
    const badges = win
      ? [
          data.newBest.stars ? '最佳星级' : '',
          data.newBest.steps ? '最少步数' : '',
          data.newBest.score ? '最高得分' : '',
        ].filter(Boolean)
      : [];
    const sub = win
      ? badges.length
        ? `<p class="result-badge">新纪录：${badges.join(' · ')}</p>`
        : `<p class="result-sub">${escapeHtml(map?.name ?? '')} · ${escapeHtml(map?.difficultyLabel ?? '')}</p>`
      : `<p class="result-sub">${data.streakBefore > 0 ? '猫跑到了棋盘边缘，连胜清零了' : '猫跑到了棋盘边缘'}</p>`;
    this.root.innerHTML = `<section class="screen screen--result ${win ? 'is-win' : 'is-lose'}">
      <div class="result-card">
        <div class="result-cat">${heroCatSvg(win ? 'pout' : 'happy')}</div>
        <h1 class="result-title">${win ? '你堵住猫啦！' : '猫逃跑了…'}</h1>
        ${starsHtml}
        ${sub}
        <div class="result-stats">
          <div class="rstat"><span class="rstat-label">步数</span><strong class="rstat-value">${data.steps}</strong></div>
          <div class="rstat"><span class="rstat-label">用时</span><strong class="rstat-value">${formatTime(data.elapsedMs)}</strong></div>
          <div class="rstat"><span class="rstat-label">得分</span><strong class="rstat-value">${data.score}</strong></div>
          <div class="rstat"><span class="rstat-label">当前连胜</span><strong class="rstat-value">${data.streak.current}</strong></div>
        </div>
        <p class="result-streak">最高连胜 ${data.streak.best}</p>
        <div class="result-actions">
          <button class="btn btn-primary btn-lg btn-block" type="button" data-act="again" data-autofocus>再来一局</button>
          <div class="result-links">
            <button class="btn btn-plain" type="button" data-act="maps">更换地图</button>
            <button class="btn btn-plain" type="button" data-act="home">返回首页</button>
          </div>
        </div>
      </div>
    </section>`;

    this.root.querySelector('[data-act="again"]')?.addEventListener('click', () => {
      this.sfx.play('click');
      this.startGame(data.mapId);
    });
    this.root.querySelector('[data-act="maps"]')?.addEventListener('click', () => {
      this.sfx.play('click');
      this.showMaps();
    });
    this.root.querySelector('[data-act="home"]')?.addEventListener('click', () => {
      this.sfx.play('click');
      this.showHome();
    });
    this.announce(win ? `胜利，${data.stars} 星，得分 ${data.score}` : '失败，猫逃跑了');
  }

  showGame(mapId: string): void {
    const map = getMap(mapId);
    if (!map) {
      this.showMaps();
      return;
    }
    this.mountGame(map, null);
  }

  recordResult(
    mapId: string,
    r: { win: boolean; stars: number; score: number; steps: number },
  ): { streak: Streak; newBest: { stars: boolean; steps: boolean; score: boolean } } {
    const newBest = { stars: false, steps: false, score: false };
    if (r.win) {
      const current = this.streak.current + 1;
      this.streak = { current, best: Math.max(this.streak.best, current) };
      const rec = this.records[mapId] ?? { bestStars: 0, bestSteps: null, bestScore: 0 };
      const next = { ...rec };
      if (r.stars > rec.bestStars) {
        next.bestStars = r.stars;
        newBest.stars = true;
      }
      if (rec.bestSteps === null || r.steps < rec.bestSteps) {
        next.bestSteps = r.steps;
        newBest.steps = true;
      }
      if (r.score > rec.bestScore) {
        next.bestScore = r.score;
        newBest.score = true;
      }
      this.records = { ...this.records, [mapId]: next };
      saveRecords(this.records);
    } else {
      this.streak = { current: 0, best: this.streak.best };
    }
    saveStreak(this.streak);
    return { streak: this.streak, newBest };
  }

  applyLoss(): void {
    this.streak = { current: 0, best: this.streak.best };
    saveStreak(this.streak);
  }

  saveSnapshot(s: Snapshot): void {
    saveSnapshotRaw(s);
  }

  clearSnapshot(): void {
    clearSnapshot();
  }

  toggleSound(): boolean {
    const next = { ...this.settings, soundOn: !this.settings.soundOn };
    this.settings = next;
    saveSettings(next);
    this.sfx.setEnabled(next.soundOn);
    if (next.soundOn) this.sfx.unlock();
    return next.soundOn;
  }

  /* ---------------- 首页 / 设置 ---------------- */

  showHome(): void {
    this.destroyGame();
    this.closeModal();
    this.screen = 'home';
    const snap = this.getValidSnapshot();
    this.root.innerHTML = `<section class="screen screen--home">
      <header class="home-top">
        <button class="icon-btn" type="button" data-act="settings" aria-label="设置">${icon('settings', 22)}</button>
      </header>
      <div class="home-hero">
        <div class="hero-cat-wrap">${heroCatSvg('idle')}</div>
        <h1 class="home-title">把猫堵住</h1>
        <p class="home-sub">你堵一格，猫走一步</p>
      </div>
      <div class="home-actions">
        <button class="btn btn-primary btn-xl btn-block" type="button" data-act="start">开始游戏</button>
        ${
          snap
            ? `<button class="btn btn-soft btn-block" type="button" data-act="resume">${icon('refresh', 18)} 继续上一局 · ${escapeHtml(snap.map.name)}</button>`
            : ''
        }
      </div>
      <div class="streak-pill" role="group" aria-label="当前连胜 ${this.streak.current}，最高连胜 ${this.streak.best}">
        <div class="streak-item"><span class="streak-label">当前连胜</span><strong class="streak-num">${this.streak.current}</strong></div>
        <span class="streak-divider" aria-hidden="true"></span>
        <div class="streak-item"><span class="streak-label">最高连胜</span><strong class="streak-num">${this.streak.best}</strong></div>
      </div>
      <p class="home-foot">无需登录 · 离线可玩 · 数据只存在本机</p>
    </section>`;

    this.root.querySelector('[data-act="settings"]')?.addEventListener('click', () => {
      this.sfx.unlock();
      this.sfx.play('click');
      this.showSettings();
    });
    this.root.querySelector('[data-act="start"]')?.addEventListener('click', () => {
      this.sfx.unlock();
      this.sfx.play('click');
      this.showMaps();
    });
    this.root.querySelector('[data-act="resume"]')?.addEventListener('click', () => {
      this.sfx.unlock();
      this.sfx.play('click');
      this.resumeSnapshot();
    });

    if (!this.settings.ruleTipSeen) this.openRuleTip(false);
  }

  private showSettings(): void {
    this.destroyGame();
    this.closeModal();
    this.screen = 'settings';
    const s = this.settings;
    this.root.innerHTML = `<section class="screen screen--settings">
      <header class="topbar">
        <button class="icon-btn" type="button" data-act="back" aria-label="返回首页">${icon('back', 22)}</button>
        <h1 class="topbar-title">设置</h1>
        <span class="topbar-side" aria-hidden="true"></span>
      </header>
      <div class="settings-body">
        <div class="settings-group">
          <button class="setting-row" type="button" data-act="sound" role="switch" aria-checked="${s.soundOn}">
            <span class="setting-row-main">${icon(s.soundOn ? 'soundOn' : 'soundOff')} 音效</span>
            <span class="switch ${s.soundOn ? 'switch--on' : ''}" aria-hidden="true"></span>
          </button>
          <button class="setting-row" type="button" data-act="rules">
            <span class="setting-row-main">${icon('flag')} 再看一遍规则</span>
            <span class="setting-row-more" aria-hidden="true">›</span>
          </button>
        </div>
        <h2 class="settings-h">数据</h2>
        <p class="settings-note">所有数据只保存在当前浏览器，不会上传。原型阶段用本地日志收集体验反馈。</p>
        <div class="settings-group">
          <button class="setting-row" type="button" data-act="export"><span class="setting-row-main">导出本地日志（JSON）</span></button>
          <button class="setting-row setting-row--danger" type="button" data-act="clear"><span class="setting-row-main">清空本地数据</span></button>
        </div>
        <div class="settings-foot">
          <p>版本 v${APP_VERSION} · Web 原型</p>
          <p>数据仅保存在本机浏览器</p>
        </div>
      </div>
    </section>`;

    this.root.querySelector('[data-act="back"]')?.addEventListener('click', () => {
      this.sfx.play('click');
      this.showHome();
    });
    this.root.querySelector('[data-act="sound"]')?.addEventListener('click', (e) => {
      const nowOn = this.toggleSound();
      if (nowOn) this.sfx.play('click');
      const btn = e.currentTarget as HTMLButtonElement;
      btn.setAttribute('aria-checked', String(nowOn));
      const main = btn.querySelector('.setting-row-main');
      if (main) main.innerHTML = `${icon(nowOn ? 'soundOn' : 'soundOff')} 音效`;
      const sw = btn.querySelector('.switch');
      if (sw) sw.className = `switch${nowOn ? ' switch--on' : ''}`;
    });
    this.root.querySelector('[data-act="rules"]')?.addEventListener('click', () => {
      this.sfx.play('click');
      this.openRuleTip(true);
    });
    this.root.querySelector('[data-act="export"]')?.addEventListener('click', () => {
      this.sfx.play('click');
      const n = exportLogs();
      this.toast(`已导出 ${n} 条本地日志`);
    });
    this.root.querySelector('[data-act="clear"]')?.addEventListener('click', () => {
      this.sfx.play('click');
      void this.confirm('清空本地数据？', '最佳记录、连胜、设置和本地日志都会被删除，无法恢复。', '清空', true).then((ok) => {
        if (!ok) return;
        clearAllData();
        this.settings = loadSettings();
        this.records = {};
        this.streak = { current: 0, best: 0 };
        this.sfx.setEnabled(this.settings.soundOn);
        logEvent('data_clear');
        this.showSettings();
        this.toast('已清空本地数据');
      });
    });
  }

  private openRuleTip(fromSettings: boolean): void {
    logEvent('rule_tip_view', { fromSettings });
    const finish = (): void => {
      this.settings = { ...this.settings, ruleTipSeen: true };
      saveSettings(this.settings);
      logEvent('rule_tip_close', { skipped: false });
      this.closeModal();
    };
    const m = this.openModal(
      `<div class="modal modal--rules" role="dialog" aria-modal="true" aria-labelledby="rules-title">
        <h2 class="modal-title" id="rules-title">怎么玩</h2>
        <ul class="rule-list">
          <li class="rule-item"><span class="rule-pic">${rulePicto(0)}</span><span class="rule-text"><strong>点空格放障碍</strong><small>点一下空格，长出一丛灌木，猫就走不过去了</small></span></li>
          <li class="rule-item"><span class="rule-pic">${rulePicto(1)}</span><span class="rule-text"><strong>你放一格，猫走一步</strong><small>猫会朝棋盘边缘跑，偶尔也会走神</small></span></li>
          <li class="rule-item"><span class="rule-pic">${rulePicto(2)}</span><span class="rule-text"><strong>把猫围到无路可走就赢</strong><small>要堵住它通往边缘的所有路，不只是身边的格子</small></span></li>
          <li class="rule-item"><span class="rule-pic">${rulePicto(3)}</span><span class="rule-text"><strong>猫跑到棋盘边缘就输</strong><small>每局可以撤销 1 次，帮你补救一步</small></span></li>
        </ul>
        <button class="btn btn-primary btn-block" type="button" data-act="ok" data-autofocus>知道了</button>
      </div>`,
      { onDismiss: finish },
    );
    m.el.querySelector('[data-act="ok"]')?.addEventListener('click', () => {
      this.sfx.play('click');
      finish();
    });
  }

  /* ---------------- 内部 ---------------- */

  private startGame(mapId: string): void {
    const map = getMap(mapId);
    if (!map) return;
    const snap = this.getValidSnapshot();
    if (snap) {
      logEvent('game_abandon', {
        mapId: snap.map.id,
        steps: snap.restored.state.steps,
        durationMs: Math.round(snap.restored.elapsedMs),
        reason: 'new_game',
      });
    }
    clearSnapshot();
    this.mountGame(map, null);
  }

  private resumeSnapshot(): void {
    const snap = this.getValidSnapshot();
    if (!snap) {
      this.toast('没有可以继续的对局');
      this.showHome();
      return;
    }
    this.mountGame(snap.map, snap.restored);
  }

  private mountGame(map: MapConfig, restored: RestoredInit | null): void {
    this.closeModal();
    this.destroyGame();
    this.screen = 'game';
    this.root.innerHTML = '';
    const game = new GameScreen(this, map, restored);
    this.game = game;
    this.root.appendChild(game.el);
  }

  private destroyGame(): void {
    if (this.game) {
      this.game.destroy();
      this.game = null;
    }
  }

  private getValidSnapshot(): ValidSnapshot | null {
    const raw = loadSnapshotRaw();
    if (!raw || typeof raw !== 'object') return null;
    const mapId = (raw as { mapId?: unknown }).mapId;
    const map = typeof mapId === 'string' ? getMap(mapId) : undefined;
    if (!map) return null;
    const restored = restoreSnapshot(raw, map);
    return restored ? { map, restored } : null;
  }

  private closeModal(): void {
    if (this.modal) {
      this.modal.backdrop.remove();
      this.modal = null;
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.modal) {
      if (e.key === 'Escape') {
        e.preventDefault();
        const m = this.modal;
        if (m.onDismiss) m.onDismiss();
        if (this.modal === m) this.closeModal();
      }
      return;
    }
    if (this.game && this.game.handleKey(e)) return;
    if (e.key === 'Escape' && (this.screen === 'settings' || this.screen === 'maps')) {
      e.preventDefault();
      this.showHome();
    }
  }

  private toast(msg: string): void {
    document.querySelectorAll('.toast').forEach((n) => n.remove());
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 2400);
  }
}
