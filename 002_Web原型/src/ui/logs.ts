import { KEYS, getJson, setJson } from './storage';

export interface LogEntry {
  t: number;
  e: string;
  [k: string]: unknown;
}

const MAX_LOGS = 300;

/** 记录一条本地日志（只存本机，不联网） */
export function logEvent(e: string, params: Record<string, unknown> = {}): void {
  const logs = getJson<LogEntry[]>(KEYS.logs, []);
  logs.push({ t: Date.now(), e, ...params });
  if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS);
  setJson(KEYS.logs, logs);
}

export function getLogs(): LogEntry[] {
  return getJson<LogEntry[]>(KEYS.logs, []);
}

/** 导出为 JSON 文件下载；返回导出的条数 */
export function exportLogs(): number {
  const logs = getLogs();
  const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  a.href = url;
  a.download = `blockcat-logs-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  logEvent('log_export', { count: logs.length });
  return logs.length;
}
