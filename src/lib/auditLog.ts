export type AuditCategory =
  | 'ai'
  | 'pc'
  | 'voice'
  | 'vision'
  | 'planner'
  | 'reminder'
  | 'alert'
  | 'smarthome'
  | 'security';

export type AuditStatus = 'ok' | 'blocked' | 'error' | 'stopped' | 'info';

export interface AuditLogEntry {
  id: string;
  ts: number;
  category: AuditCategory;
  status: AuditStatus;
  actor: string;
  action: string;
  detail: string;
}

const STORAGE_KEY = 'zara_permanent_audit_log_v1';
const MAX_ENTRIES = 500;

export function loadAuditLog(): AuditLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as AuditLogEntry[]).slice(0, MAX_ENTRIES) : [];
  } catch {
    return [];
  }
}

export function saveAuditLog(entries: AuditLogEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    // ignore storage quota errors
  }
}

export function createAuditEntry(input: {
  category: AuditCategory;
  status: AuditStatus;
  actor: string;
  action: string;
  detail: string;
}): AuditLogEntry {
  return {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ts: Date.now(),
    category: input.category,
    status: input.status,
    actor: input.actor.slice(0, 40),
    action: input.action.slice(0, 100),
    detail: input.detail.slice(0, 500),
  };
}

export function exportAuditLogJson(entries: AuditLogEntry[]): void {
  const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `zara-audit-log-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportAuditLogCsv(entries: AuditLogEntry[]): void {
  const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    'timestamp,category,status,actor,action,detail',
    ...entries.map((e) =>
      [
        esc(new Date(e.ts).toISOString()),
        esc(e.category),
        esc(e.status),
        esc(e.actor),
        esc(e.action),
        esc(e.detail),
      ].join(',')
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `zara-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
