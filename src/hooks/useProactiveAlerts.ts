import { useEffect, useRef, useState } from 'react';
import type { SystemHealthSnapshot } from '../lib/commandData';

export interface ProactiveAlertItem {
  id: string;
  severity: 'warn' | 'critical' | 'info';
  title: string;
  detail: string;
  ts: number;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
}

export function useProactiveAlerts(params: {
  enabled: boolean;
  onNewAlert?: (alert: ProactiveAlertItem) => void;
}) {
  const [health, setHealth] = useState<SystemHealthSnapshot>({
    ramUsedPct: null,
    diskUsedPct: null,
    diskFreeGb: null,
    batteryPct: null,
    isCharging: null,
    browserStoragePct: null,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    desktopLocalEnabled: false,
    updatedAtMs: Date.now(),
  });
  const [alerts, setAlerts] = useState<ProactiveAlertItem[]>([]);
  const lastFiredRef = useRef<Record<string, number>>({});
  const onNewAlertRef = useRef(params.onNewAlert);
  onNewAlertRef.current = params.onNewAlert;

  const pushAlert = (key: string, alert: Omit<ProactiveAlertItem, 'id' | 'ts'>, cooldownMs = 600_000) => {
    const now = Date.now();
    if (lastFiredRef.current[key] && now - lastFiredRef.current[key] < cooldownMs) return;
    lastFiredRef.current[key] = now;
    const item: ProactiveAlertItem = { ...alert, id: `${key}_${now}`, ts: now };
    setAlerts((prev) => [item, ...prev].slice(0, 12));
    onNewAlertRef.current?.(item);
  };

  useEffect(() => {
    if (!params.enabled) return;
    let cancelled = false;

    const checkSystem = async () => {
      let batteryPct: number | null = null;
      let isCharging: boolean | null = null;
      let browserStoragePct: number | null = null;
      let ramUsedPct: number | null = null;
      let diskUsedPct: number | null = null;
      let diskFreeGb: number | null = null;
      let desktopLocalEnabled = false;

      // 1. Browser Battery API
      const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> };
      if (typeof nav.getBattery === 'function') {
        try {
          const bat = await nav.getBattery();
          batteryPct = Math.round(bat.level * 100);
          isCharging = Boolean(bat.charging);
        } catch {
          // ignore unsupported browser battery API
        }
      }

      // 2. Browser Storage Quota API
      if (navigator.storage && typeof navigator.storage.estimate === 'function') {
        try {
          const est = await navigator.storage.estimate();
          if (est.quota && est.quota > 0 && typeof est.usage === 'number') {
            browserStoragePct = Math.round((est.usage / est.quota) * 100);
          }
        } catch {
          // ignore
        }
      }

      // 3. Backend / Desktop real PC metrics
      try {
        const res = await fetch('/api/pc/health-metrics', { signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const data = (await res.json()) as {
            ramUsedPct?: number | null;
            diskUsedPct?: number | null;
            diskFreeGb?: number | null;
            batteryPct?: number | null;
            isCharging?: boolean | null;
            desktopLocalEnabled?: boolean;
          };
          desktopLocalEnabled = Boolean(data.desktopLocalEnabled);
          if (typeof data.ramUsedPct === 'number') ramUsedPct = data.ramUsedPct;
          if (typeof data.diskUsedPct === 'number') diskUsedPct = data.diskUsedPct;
          if (typeof data.diskFreeGb === 'number') diskFreeGb = data.diskFreeGb;
          if (typeof data.batteryPct === 'number') batteryPct = data.batteryPct;
          if (typeof data.isCharging === 'boolean') isCharging = data.isCharging;
        }
      } catch {
        // ignore transient errors
      }

      if (cancelled) return;
      const online = navigator.onLine;
      setHealth({
        ramUsedPct,
        diskUsedPct,
        diskFreeGb,
        batteryPct,
        isCharging,
        browserStoragePct,
        online,
        desktopLocalEnabled,
        updatedAtMs: Date.now(),
      });

      if (batteryPct !== null && batteryPct <= 20 && !isCharging) {
        pushAlert('battery_low', {
          severity: batteryPct <= 10 ? 'critical' : 'warn',
          title: `Low Battery (${batteryPct}%)`,
          detail: 'Plug in your charger to prevent interruption.',
        });
      }
      if (diskUsedPct !== null && diskUsedPct >= 88) {
        pushAlert('disk_high', {
          severity: diskUsedPct >= 95 ? 'critical' : 'warn',
          title: `Disk Nearly Full (${diskUsedPct}%)`,
          detail: diskFreeGb !== null ? `Only ${diskFreeGb} GB free on C: drive.` : 'Free up disk space soon.',
        });
      }
      if (browserStoragePct !== null && browserStoragePct >= 85) {
        pushAlert('storage_quota', {
          severity: 'warn',
          title: `App Storage High (${browserStoragePct}%)`,
          detail: 'Browser storage quota is filling up.',
        });
      }
      if (ramUsedPct !== null && ramUsedPct >= 90 && desktopLocalEnabled) {
        pushAlert('ram_high', {
          severity: 'warn',
          title: `High RAM Usage (${ramUsedPct}%)`,
          detail: 'Consider closing unused desktop apps.',
        });
      }
    };

    const handleOffline = () => {
      setHealth((h) => ({ ...h, online: false, updatedAtMs: Date.now() }));
      pushAlert('offline', {
        severity: 'warn',
        title: 'Internet Disconnected',
        detail: 'Cloud AI calls paused until connection returns.',
      }, 30_000);
    };
    const handleOnline = () => {
      setHealth((h) => ({ ...h, online: true, updatedAtMs: Date.now() }));
      pushAlert('online', {
        severity: 'info',
        title: 'Back Online',
        detail: 'Internet connection restored.',
      }, 30_000);
    };

    void checkSystem();
    const timer = window.setInterval(() => void checkSystem(), 45_000);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [params.enabled]);

  const dismissAlert = (id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  };

  return { health, alerts, dismissAlert };
}
