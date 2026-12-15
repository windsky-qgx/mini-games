/**
 * 音效：全部用 Web Audio API 程序合成，无音频文件、无背景音乐。
 * 浏览器自动播放策略：首次用户交互后调用 unlock() 创建/恢复 AudioContext。
 * 任何异常都静默降级，不影响游戏。
 */

export type SfxName = 'place' | 'invalid' | 'step' | 'click' | 'undo' | 'win' | 'lose' | 'star';

interface Blip {
  freq: number;
  to?: number;
  start?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private enabled = true;

  setEnabled(v: boolean): void {
    this.enabled = v;
  }

  /** 在用户手势（点击）里调用，解锁音频 */
  unlock(): void {
    if (!this.enabled) return;
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      /* 静默降级 */
    }
  }

  private blip(o: Blip): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + (o.start ?? 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = o.type ?? 'sine';
      osc.frequency.setValueAtTime(o.freq, t0);
      if (o.to !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + o.dur);
      }
      const vol = o.vol ?? 0.12;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + o.dur + 0.03);
    } catch {
      /* 忽略单个音符失败 */
    }
  }

  play(name: SfxName): void {
    if (!this.enabled || !this.ctx) return;
    switch (name) {
      case 'place':
        this.blip({ freq: 260, to: 165, dur: 0.11, type: 'triangle', vol: 0.22 });
        this.blip({ freq: 110, to: 70, dur: 0.1, type: 'sine', vol: 0.18 });
        break;
      case 'invalid':
        this.blip({ freq: 150, to: 118, dur: 0.1, type: 'square', vol: 0.045 });
        break;
      case 'step':
        this.blip({ freq: 560, to: 420, dur: 0.07, type: 'sine', vol: 0.07 });
        break;
      case 'click':
        this.blip({ freq: 420, to: 520, dur: 0.05, type: 'sine', vol: 0.06 });
        break;
      case 'undo':
        this.blip({ freq: 380, to: 250, dur: 0.12, type: 'triangle', vol: 0.1 });
        break;
      case 'win':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.blip({ freq: f, dur: 0.16, start: i * 0.09, type: 'triangle', vol: 0.16 }),
        );
        // 一声轻轻的 “喵~”（滑音模拟）
        this.blip({ freq: 720, to: 520, start: 0.42, dur: 0.16, type: 'sawtooth', vol: 0.022 });
        this.blip({ freq: 520, to: 760, start: 0.56, dur: 0.14, type: 'sawtooth', vol: 0.018 });
        break;
      case 'lose':
        [392, 311.13, 261.63].forEach((f, i) =>
          this.blip({ freq: f, dur: 0.18, start: i * 0.12, type: 'triangle', vol: 0.14 }),
        );
        this.blip({ freq: 640, to: 880, start: 0.4, dur: 0.14, type: 'sawtooth', vol: 0.02 });
        break;
      case 'star':
        this.blip({ freq: 880, to: 1174.66, dur: 0.12, type: 'triangle', vol: 0.1 });
        break;
    }
  }
}
