import type { Snapshot } from '../core/rules';

export interface Settings {
  soundOn: boolean;
  ruleTipSeen: boolean;
}

export interface MapRecord {
  bestStars: number;
  bestSteps: number | null;
  bestScore: number;
}

export type Records = Record<string, MapRecord>;

export interface Streak {
  current: number;
  best: number;
}

export const DEFAULT_SETTINGS: Settings = { soundOn: true, ruleTipSeen: false };
export const DEFAULT_STREAK: Streak = { current: 0, best: 0 };

export const KEYS = {
  settings: 'bc.settings',
  records: 'bc.records',
  streak: 'bc.streak',
  snapshot: 'bc.snapshot',
  logs: 'bc.logs',
} as const;

/** localStorage 不可用（隐私模式/容量满/被禁用）时的内存兜底 */
const mem = new Map<string, string>();

export function rawGet(key: string): string | null {
  try {
    const v = localStorage.getItem(key);
    if (v !== null) {
      mem.set(key, v);
      return v;
    }
  } catch {
    /* 忽略：降级为内存 */
  }
  return mem.get(key) ?? null;
}

export function rawSet(key: string, value: string): void {
  mem.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 忽略：仅保存在内存中，不阻塞游戏 */
  }
}

export function rawRemove(key: string): void {
  mem.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    /* 忽略 */
  }
}

export function getJson<T>(key: string, fallback: T): T {
  const raw = rawGet(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function setJson(key: string, value: unknown): void {
  rawSet(key, JSON.stringify(value));
}

export function loadSettings(): Settings {
  const s = getJson<Partial<Settings>>(KEYS.settings, {});
  return { soundOn: s.soundOn !== false, ruleTipSeen: s.ruleTipSeen === true };
}

export function saveSettings(s: Settings): void {
  setJson(KEYS.settings, s);
}

export function loadRecords(): Records {
  const r = getJson<Records>(KEYS.records, {});
  return r && typeof r === 'object' ? r : {};
}

export function saveRecords(r: Records): void {
  setJson(KEYS.records, r);
}

export function loadStreak(): Streak {
  const s = getJson<Partial<Streak>>(KEYS.streak, {});
  return {
    current: Math.max(0, Math.floor(Number(s.current) || 0)),
    best: Math.max(0, Math.floor(Number(s.best) || 0)),
  };
}

export function saveStreak(s: Streak): void {
  setJson(KEYS.streak, s);
}

export function loadSnapshotRaw(): unknown {
  return getJson<unknown>(KEYS.snapshot, null);
}

export function saveSnapshotRaw(s: Snapshot): void {
  setJson(KEYS.snapshot, s);
}

export function clearSnapshot(): void {
  rawRemove(KEYS.snapshot);
}

export function clearAllData(): void {
  for (const k of Object.values(KEYS)) rawRemove(k);
}
