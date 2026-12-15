import type { Board } from '../core/board';
import type { MapConfig } from '../core/maps';
import { keyOf } from '../core/geometry';
import {
  canUndo,
  checkPlace,
  computeResult,
  createGame,
  moveCat,
  placeBlock,
  serializeSnapshot,
  undoMove,
  type GameState,
  type Snapshot,
} from '../core/rules';
import { BoardView } from './boardSvg';
import { icon } from './icons';
import { logEvent } from './logs';
import type { Sfx } from './audio';
import type { Settings, Streak } from './storage';
import { escapeHtml, formatTime, randomSeed } from './util';

export interface ResultData {
  mapId: string;
  win: boolean;
  stars: 0 | 1 | 2 | 3;
  score: number;
  steps: number;
  elapsedMs: number;
  streak: Streak;
  streakBefore: number;
  newBest: { stars: boolean; steps: boolean; score: boolean };
}

export interface ModalHandle {
  el: HTMLElement;
  close(): void;
}

export interface GameHost {
  readonly sfx: Sfx;
  readonly settings: Settings;
  readonly streak: Streak;
  announce(msg: string): void;
  openModal(html: string, opts?: { onDismiss?: () => void }): ModalHandle;
  confirm(title: string, message: string, confirmLabel: string, danger?: boolean): Promise<boolean>;
  showMaps(): void;
  showResult(data: ResultData): void;
  showGame(mapId: string): void;
  recordResult(
    mapId: string,
    r: { win: boolean; stars: number; score: number; steps: number },
  ): { streak: Streak; newBest: { stars: boolean; steps: boolean; score: boolean } };
  applyLoss(): void;
  saveSnapshot(s: Snapshot): void;
  clearSnapshot(): void;
  toggleSound(): boolean;
}

export interface RestoredInit {
  state: GameState;
  elapsedMs: number;
  started: boolean;
}

const ANIM = {
  blockPopMs: 160,
  catMoveMs: 240,
  winHoldMs: 700,
  loseHoldMs: 600,
} as const;

const KEY_MOVES: Record<string, { dq: number; dr: number }> = {
  ArrowLeft: { dq: -1, dr: 0 },
  ArrowRight: { dq: 1, dr: 0 },
  ArrowUp: { dq: 1, dr: -1 },
  ArrowDown: { dq: -1, dr: 1 },
};

/** 对局屏：棋盘、回合驱动、计时、撤销、暂停、键盘、快照 */
export class GameScreen {
  readonly el: HTMLElement;
  private host: GameHost;
  private map: MapConfig;
  private board: Board;
  private state: GameState;
  private view: BoardView;
  private elapsedMs: number;
  private runningSince: number | null;
  private started: boolean;
  private paused = false;
  private locked = false;
  private destroyed = false;
  private timeouts = new Set<number>();
  private tickHandle: number;
  private cursor: number | null = null;
  private stepsEl: HTMLElement;
  private timeEl: HTMLElement;
  private undoBtn: HTMLButtonElement;
  private undoCountEl: HTMLElement;
  private pauseBtn: HTMLButtonElement;
  private soundBtn: HTMLButtonElement;

  constructor(host: GameHost, map: MapConfig, restored: RestoredInit | null) {
    this.host = host;
    this.map = map;
    this.board = map.board;
    if (restored) {
      this.state = restored.state;
      this.elapsedMs = restored.elapsedMs;
      this.started = restored.started;
      this.runningSince = restored.started ? performance.now() : null;
    } else {
      this.state = createGame(map, randomSeed());
      this.elapsedMs = 0;
      this.started = false;
      this.runningSince = null;
    }

    const soundOn = host.settings.soundOn;
    const el = document.createElement('section');
    el.className = 'screen screen--game';
    el.innerHTML = `
      <header class="hud">
        <button class="icon-btn hud-pause" type="button" data-act="pause" aria-label="暂停游戏">${icon('pause', 22)}</button>
        <div class="hud-stats" aria-live="off">
          <div class="stat"><span class="stat-label">步数</span><span class="stat-value" data-hud="steps">0</span></div>
          <div class="stat"><span class="stat-label">用时</span><span class="stat-value" data-hud="time">00:00</span></div>
        </div>
        <span class="hud-map">${escapeHtml(map.name)}</span>
      </header>
      <main class="board-wrap"></main>
      <footer class="game-foot">
        <button class="btn btn-undo" type="button" data-act="undo" disabled>
          ${icon('undo', 20)}<span>撤销</span><span class="undo-count" data-hud="undo">×0</span>
        </button>
        <button class="icon-btn sound-btn" type="button" data-act="sound" aria-label="音效" aria-pressed="${soundOn}">${icon(soundOn ? 'soundOn' : 'soundOff', 20)}</button>
      </footer>
    `;
    this.el = el;
    this.stepsEl = el.querySelector('[data-hud="steps"]') as HTMLElement;
    this.timeEl = el.querySelector('[data-hud="time"]') as HTMLElement;
    this.undoBtn = el.querySelector('[data-act="undo"]') as HTMLButtonElement;
    this.undoCountEl = el.querySelector('[data-hud="undo"]') as HTMLElement;
    this.pauseBtn = el.querySelector('[data-act="pause"]') as HTMLButtonElement;
    this.soundBtn = el.querySelector('[data-act="sound"]') as HTMLButtonElement;

    this.view = new BoardView(this.board, (idx) => this.handleCell(idx));
    (el.querySelector('.board-wrap') as HTMLElement).appendChild(this.view.svg);

    if (restored) {
      this.state.blocks.forEach((idx) => this.view.addBlock(idx, false));
      this.view.setCat(this.state.cat, false);
    }

    this.pauseBtn.addEventListener('click', () => this.openPause());
    this.undoBtn.addEventListener('click', () => this.handleUndo());
    this.soundBtn.addEventListener('click', () => {
      const on = this.host.toggleSound();
      if (on) this.host.sfx.play('click');
      this.updateSoundBtn();
    });

    logEvent('game_start', { mapId: map.id, resumed: Boolean(restored) });
    this.updateHud();
    this.tickHandle = window.setInterval(() => this.updateTime(), 200);
  }

  /* ---------------- 计时 ---------------- */

  private currentElapsed(): number {
    return this.elapsedMs + (this.runningSince !== null ? performance.now() - this.runningSince : 0);
  }

  private commitTimer(): void {
    if (this.runningSince !== null) {
      this.elapsedMs += performance.now() - this.runningSince;
      this.runningSince = null;
    }
  }

  private updateTime(): void {
    if (this.destroyed) return;
    this.timeEl.textContent = formatTime(this.currentElapsed());
  }

  /* ---------------- HUD ---------------- */

  private updateHud(): void {
    this.stepsEl.textContent = String(this.state.steps);
    this.timeEl.textContent = formatTime(this.currentElapsed());
    this.undoCountEl.textContent = `×${this.state.undoLeft}`;
    this.undoBtn.disabled = this.locked || this.paused || !canUndo(this.state);
    this.pauseBtn.disabled = this.locked || this.state.status !== 'playing';
    this.updateSoundBtn();
  }

  /** 让底部的音效按钮与当前设置（含暂停弹窗里的开关）保持一致 */
  private updateSoundBtn(): void {
    const on = this.host.settings.soundOn;
    this.soundBtn.innerHTML = icon(on ? 'soundOn' : 'soundOff', 20);
    this.soundBtn.setAttribute('aria-pressed', String(on));
  }

  private after(ms: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.timeouts.delete(id);
      fn();
    }, ms);
    this.timeouts.add(id);
  }

  private saveSnapshot(): void {
    if (this.state.status !== 'playing') return;
    this.host.saveSnapshot(serializeSnapshot(this.state, Math.round(this.currentElapsed()), this.started));
  }

  /* ---------------- 回合 ---------------- */

  private handleCell(idx: number): void {
    if (this.locked || this.paused || this.state.status !== 'playing') return;
    const check = checkPlace(this.board, this.state, idx);
    if (check !== 'ok') {
      this.view.shake(idx);
      this.host.sfx.play('invalid');
      logEvent('move_invalid', { reason: check });
      this.host.announce(check === 'cat' ? '这是猫所在的格子，换个位置' : check === 'block' ? '这里已经有障碍了' : '这里不能放障碍');
      return;
    }
    if (!this.started) {
      this.started = true;
      this.runningSince = performance.now();
    }
    this.host.sfx.play('place');
    this.state = placeBlock(this.board, this.state, idx);
    this.view.addBlock(idx, true);
    const cell = this.board.cells[idx];
    logEvent('move_place', { mapId: this.map.id, step: this.state.steps, q: cell.q, r: cell.r });
    if (this.state.status === 'won') {
      this.updateHud();
      this.finish();
      return;
    }
    this.locked = true;
    this.updateHud();
    this.after(ANIM.blockPopMs, () => this.catTurn());
  }

  private catTurn(): void {
    if (this.destroyed || this.state.status !== 'playing') return;
    const from = this.state.cat;
    this.state = moveCat(this.board, this.state);
    const to = this.state.cat;
    logEvent('cat_move', { mapId: this.map.id, step: this.state.steps, from, to, escaped: this.state.status === 'lost' });
    this.view.setCat(to, true);
    this.host.sfx.play('step');
    this.after(ANIM.catMoveMs, () => {
      if (this.destroyed) return;
      if (this.state.status === 'lost') {
        this.finish();
        return;
      }
      this.locked = false;
      this.updateHud();
      this.saveSnapshot();
    });
  }

  private finish(): void {
    if (this.state.status === 'playing') return;
    this.locked = true;
    this.commitTimer();
    const elapsed = this.elapsedMs;
    const result = computeResult(this.state, this.map, elapsed / 1000);
    const win = result.win;
    this.view.setCatMood(win ? 'pout' : 'happy');
    this.updateHud();

    const streakBefore = this.host.streak.current;
    const recorded = this.host.recordResult(this.map.id, {
      win,
      stars: result.stars,
      score: result.score,
      steps: this.state.steps,
    });
    logEvent('game_end', {
      mapId: this.map.id,
      result: win ? 'win' : 'lose',
      steps: this.state.steps,
      durationMs: Math.round(elapsed),
      stars: result.stars,
      score: result.score,
      usedUndo: this.state.usedUndo,
      streak: recorded.streak.current,
      bestStreak: recorded.streak.best,
    });
    this.host.clearSnapshot();
    this.host.sfx.play(win ? 'win' : 'lose');
    this.host.announce(win ? '你堵住猫啦！' : '猫跑到了棋盘边缘，猫逃跑了');

    this.after(win ? ANIM.winHoldMs : ANIM.loseHoldMs, () => {
      if (this.destroyed) return;
      this.host.showResult({
        mapId: this.map.id,
        win,
        stars: result.stars,
        score: result.score,
        steps: this.state.steps,
        elapsedMs: elapsed,
        streak: recorded.streak,
        streakBefore,
        newBest: recorded.newBest,
      });
    });
  }

  private handleUndo(): void {
    if (this.locked || this.paused || this.state.status !== 'playing') return;
    if (!canUndo(this.state)) {
      this.host.sfx.play('invalid');
      this.host.announce(this.state.undoLeft <= 0 ? '本局的撤销次数已经用完' : '还没有可以撤销的回合');
      return;
    }
    const last = this.state.history[this.state.history.length - 1];
    this.state = undoMove(this.state);
    this.view.removeBlock(last.blocked);
    this.view.setCat(this.state.cat, true);
    this.host.sfx.play('undo');
    logEvent('undo', { mapId: this.map.id, step: this.state.steps });
    this.updateHud();
    this.saveSnapshot();
  }

  /* ---------------- 暂停 ---------------- */

  openPause(): void {
    if (this.paused || this.destroyed || this.state.status !== 'playing') return;
    this.paused = true;
    this.commitTimer();
    this.updateHud();
    this.showPauseModal();
  }

  /** 页面切到后台时自动暂停 */
  onHidden(): void {
    if (this.state.status === 'playing' && !this.paused) this.openPause();
  }

  private resumeFromPause(): void {
    this.paused = false;
    if (this.started && this.runningSince === null) this.runningSince = performance.now();
    this.updateHud();
  }

  private showPauseModal(): void {
    const soundOn = this.host.settings.soundOn;
    const modal = this.host.openModal(
      `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="pause-title">
        <h2 class="modal-title" id="pause-title">游戏暂停</h2>
        <p class="modal-sub">${escapeHtml(this.map.name)} · 已走 ${this.state.steps} 步</p>
        <div class="modal-actions">
          <button class="btn btn-primary btn-block" type="button" data-pact="resume" data-autofocus>继续游戏</button>
          <button class="btn btn-ghost btn-block" type="button" data-pact="restart">重新开始</button>
          <button class="btn btn-ghost btn-block" type="button" data-pact="leave">返回地图选择</button>
        </div>
        <button class="setting-row setting-row--modal" type="button" data-pact="sound" role="switch" aria-checked="${soundOn}">
          <span class="setting-row-main">${icon(soundOn ? 'soundOn' : 'soundOff')} 音效</span>
          <span class="switch ${soundOn ? 'switch--on' : ''}" aria-hidden="true"></span>
        </button>
      </div>`,
      { onDismiss: () => this.resumeFromPause() },
    );
    const root = modal.el;
    root.querySelector('[data-pact="resume"]')?.addEventListener('click', () => {
      this.host.sfx.play('click');
      modal.close();
      this.resumeFromPause();
    });
    root.querySelector('[data-pact="restart"]')?.addEventListener('click', () => {
      this.host.sfx.play('click');
      void this.host
        .confirm('重新开始？', '这一局会按失败处理，当前连胜将清零。', '重新开始', true)
        .then((ok) => {
          if (this.destroyed) return;
          if (!ok) {
            this.showPauseModal();
            return;
          }
          this.abandon('restart');
          this.host.showGame(this.map.id);
        });
    });
    root.querySelector('[data-pact="leave"]')?.addEventListener('click', () => {
      this.host.sfx.play('click');
      void this.host
        .confirm('返回地图选择？', '当前这一局会按失败处理，连胜将清零。', '返回地图', true)
        .then((ok) => {
          if (this.destroyed) return;
          if (!ok) {
            this.showPauseModal();
            return;
          }
          this.abandon('leave');
          this.host.showMaps();
        });
    });
    root.querySelector('[data-pact="sound"]')?.addEventListener('click', (e) => {
      const nowOn = this.host.toggleSound();
      const btn = e.currentTarget as HTMLButtonElement;
      btn.setAttribute('aria-checked', String(nowOn));
      const main = btn.querySelector('.setting-row-main');
      if (main) main.innerHTML = `${icon(nowOn ? 'soundOn' : 'soundOff')} 音效`;
      const sw = btn.querySelector('.switch');
      if (sw) sw.className = `switch${nowOn ? ' switch--on' : ''}`;
      if (nowOn) this.host.sfx.play('click');
    });
  }

  private abandon(reason: 'restart' | 'leave'): void {
    this.commitTimer();
    logEvent('game_abandon', {
      mapId: this.map.id,
      steps: this.state.steps,
      durationMs: Math.round(this.elapsedMs),
      reason,
    });
    this.host.applyLoss();
    this.host.clearSnapshot();
  }

  /* ---------------- 键盘 ---------------- */

  /** 由 App 统一分发键盘事件；返回 true 表示已处理 */
  handleKey(e: KeyboardEvent): boolean {
    if (this.destroyed) return false;
    if (e.key === 'Escape') {
      if (this.state.status === 'playing' && !this.paused) {
        e.preventDefault();
        this.openPause();
        return true;
      }
      return false;
    }
    if (this.locked || this.paused || this.state.status !== 'playing') return false;
    const mv = KEY_MOVES[e.key];
    if (mv) {
      e.preventDefault();
      const cur = this.board.cells[this.cursor ?? this.state.cat];
      const next = this.board.index.get(keyOf({ q: cur.q + mv.dq, r: cur.r + mv.dr }));
      if (next !== undefined) {
        this.cursor = next;
        this.view.setCursor(next);
        this.host.sfx.play('click');
      }
      return true;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      if (this.cursor !== null) {
        e.preventDefault();
        this.handleCell(this.cursor);
      }
      return true;
    }
    if (e.key === 'z' || e.key === 'Z') {
      e.preventDefault();
      this.handleUndo();
      return true;
    }
    return false;
  }

  destroy(): void {
    this.destroyed = true;
    for (const id of this.timeouts) clearTimeout(id);
    this.timeouts.clear();
    clearInterval(this.tickHandle);
    this.el.remove();
  }
}
