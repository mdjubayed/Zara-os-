import type { AgentTaskItem, LanguageCode, MemoryItem } from '../types/maya';

export interface ScheduledReminder {
  id: string;
  title: string;
  datetimeIso: string; // local YYYY-MM-DDTHH:mm
  repeatDaily: boolean;
  notes?: string;
  completed: boolean;
  lastTriggeredDate?: string; // YYYY-MM-DD
  createdAtMs: number;
}

export interface SmartHomeDevice {
  id: string;
  name: string;
  kind: 'light' | 'fan' | 'ac' | 'switch';
  provider: 'homeassistant' | 'webhook';
  baseUrl?: string;
  entityId?: string;
  token?: string;
  webhookUrl?: string;
  lastKnownState?: 'on' | 'off' | 'unknown';
  createdAtMs: number;
}

export interface GoalPlanStep {
  id: string;
  title: string;
  prompt: string;
  maxRetries: number;
  attempts: number;
  status: 'pending' | 'running' | 'done' | 'failed' | 'stopped';
  output?: string;
  error?: string;
}

export interface GoalPlanRun {
  id: string;
  goal: string;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'stopped';
  steps: GoalPlanStep[];
  createdAtMs: number;
}

export interface SystemHealthSnapshot {
  ramUsedPct: number | null;
  diskUsedPct: number | null;
  diskFreeGb: number | null;
  batteryPct: number | null;
  isCharging: boolean | null;
  browserStoragePct: number | null;
  online: boolean;
  desktopLocalEnabled: boolean;
  updatedAtMs: number;
}

const REMINDERS_KEY = 'zara_calendar_reminders_v1';
const SMARTHOME_KEY = 'zara_smarthome_devices_v1';
const BRIEFING_DATE_KEY = 'zara_last_briefing_date_v1';

export function loadReminders(): ScheduledReminder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(REMINDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ScheduledReminder[]) : [];
  } catch {
    return [];
  }
}

export function saveReminders(items: ScheduledReminder[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REMINDERS_KEY, JSON.stringify(items));
  } catch {
    // ignore quota error
  }
}

export function exportReminderIcs(item: ScheduledReminder): void {
  const dt = new Date(item.datetimeIso);
  if (Number.isNaN(dt.getTime())) return;
  const pad = (n: number) => String(n).padStart(2, '0');
  const toIcsUtc = (d: Date) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
      d.getUTCHours()
    )}${pad(d.getUTCMinutes())}00Z`;
  const end = new Date(dt.getTime() + 30 * 60 * 1000);
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Zara OS//Calendar//EN',
    'BEGIN:VEVENT',
    `UID:${item.id}@zaraos.local`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(dt)}`,
    `DTEND:${toIcsUtc(end)}`,
    `SUMMARY:${item.title.replace(/\r?\n/g, ' ')}`,
    item.notes ? `DESCRIPTION:${item.notes.replace(/\r?\n/g, '\\n')}` : '',
    item.repeatDaily ? 'RRULE:FREQ=DAILY' : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'event'}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export function loadSmartHomeDevices(): SmartHomeDevice[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SMARTHOME_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SmartHomeDevice[]) : [];
  } catch {
    return [];
  }
}

export function saveSmartHomeDevices(items: SmartHomeDevice[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SMARTHOME_KEY, JSON.stringify(items));
  } catch {
    // ignore quota error
  }
}

export function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function getLastBriefingDate(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(BRIEFING_DATE_KEY) || '';
}

export function markBriefingDoneToday(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(BRIEFING_DATE_KEY, getTodayKey());
}

export function buildMorningBriefingText(params: {
  lang: LanguageCode;
  userName: string;
  personaName: string;
  tasks: AgentTaskItem[];
  reminders: ScheduledReminder[];
  memories: MemoryItem[];
  health: SystemHealthSnapshot;
}): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString(params.lang === 'bn' ? 'bn-BD' : 'en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const timeStr = now.toLocaleTimeString(params.lang === 'bn' ? 'bn-BD' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const pendingTasks = params.tasks.filter(
    (t) => t.status !== 'completed' && t.status !== 'failed'
  );
  const todayKey = getTodayKey();
  const todayReminders = params.reminders.filter(
    (r) => !r.completed && (r.repeatDaily || r.datetimeIso.startsWith(todayKey))
  );
  const alerts: string[] = [];
  if (typeof params.health.batteryPct === 'number' && params.health.batteryPct <= 25 && !params.health.isCharging) {
    alerts.push(
      params.lang === 'bn'
        ? `ব্যাটারি কম (${params.health.batteryPct}%)`
        : `Low battery (${params.health.batteryPct}%)`
    );
  }
  if (typeof params.health.diskUsedPct === 'number' && params.health.diskUsedPct >= 85) {
    alerts.push(
      params.lang === 'bn'
        ? `স্টোরেজ প্রায় ভর্তি (${params.health.diskUsedPct}%)`
        : `Disk nearly full (${params.health.diskUsedPct}%)`
    );
  }
  if (typeof params.health.ramUsedPct === 'number' && params.health.ramUsedPct >= 85) {
    alerts.push(
      params.lang === 'bn'
        ? `RAM ব্যবহার বেশি (${params.health.ramUsedPct}%)`
        : `High RAM usage (${params.health.ramUsedPct}%)`
    );
  }

  const topMem = params.memories.slice(0, 2).map((m) => m.topic || m.content.slice(0, 40));

  if (params.lang === 'bn') {
    const lines = [
      `সুপ্রভাত ${params.userName}! আমি ${params.personaName}। আজ ${dateStr}, সময় ${timeStr}।`,
      `• বাকি কাজ: ${pendingTasks.length}টি${
        pendingTasks[0] ? ` (প্রথম: ${pendingTasks[0].title})` : ''
      }`,
      `• আজকের রিমাইন্ডার/ইভেন্ট: ${todayReminders.length}টি${
        todayReminders[0] ? ` (পরবর্তী: ${todayReminders[0].title})` : ''
      }`,
      `• সিস্টেম সতর্কতা: ${alerts.length > 0 ? alerts.join(', ') : 'সবকিছু স্বাভাবিক আছে।'}`,
      topMem.length > 0 ? `• মনে রাখা অগ্রাধিকার: ${topMem.join(' · ')}` : '',
    ];
    return lines.filter(Boolean).join('\n');
  }

  const lines = [
    `Good morning, ${params.userName}. This is ${params.personaName}. Today is ${dateStr}, ${timeStr}.`,
    `• Pending tasks: ${pendingTasks.length}${pendingTasks[0] ? ` (Next: ${pendingTasks[0].title})` : ''}`,
    `• Today's schedule & reminders: ${todayReminders.length}${
      todayReminders[0] ? ` (Upcoming: ${todayReminders[0].title})` : ''
    }`,
    `• System alerts: ${alerts.length > 0 ? alerts.join(', ') : 'All systems nominal.'}`,
    topMem.length > 0 ? `• Top priorities in memory: ${topMem.join(' · ')}` : '',
  ];
  return lines.filter(Boolean).join('\n');
}
