'use client';

import React, { useEffect, useState } from 'react';
import { Bell, Monitor, Moon, Sliders, Sun, Volume2 } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import {
  applyGoalPreset,
  GOAL_PRESET_ORDER,
  GOAL_PRESETS,
} from '@/lib/settings/modules';
import { useOptionalTheme, type Theme } from '@/components/theme/theme-provider';
import { GlassSwitch } from '@/components/ui/glass-switch';
import type { FeatureModules, GoalPresetId, UserSettings } from '@/types/settings';

const MODULE_META: Array<{ key: keyof FeatureModules; label: string; desc: string }> = [
  { key: 'progression', label: 'Auto-Progression', desc: 'Suggest next weights and reps based on your recent sessions' },
  { key: 'effort', label: 'Effort Tracking (RIR / RPE)', desc: 'Log how close each set was to failure' },
  { key: 'equipmentMath', label: 'Equipment & Plate Math', desc: 'Barbell plate calculator, machine pin stacks, and gym profiles' },
  { key: 'unilateral', label: 'Unilateral L/R Sets', desc: 'Track left and right sides separately with a side-switch timer' },
  { key: 'intensifiers', label: 'Advanced Set Types', desc: 'Drop sets, rest-pause, cluster reps, and failure sets' },
  { key: 'recovery', label: 'Muscle Recovery', desc: 'Estimated recovery readiness and weekly set targets by muscle' },
  { key: 'calisthenics', label: 'Calisthenics & Holds', desc: 'Timed hold timer, assisted exercises, and skill progression ladders' },
];

const PRESET_SHORT_LABELS: Record<GoalPresetId, string> = {
  general: 'General',
  hypertrophy: 'Hypertrophy',
  powerlifting: 'Powerlifting',
  calisthenics: 'Calisthenics',
  power: 'Power User',
};

async function updateSettings(patch: Partial<UserSettings>): Promise<void> {
  const current = await db.userSettings.get('active');
  if (!current) return;
  await db.userSettings.put({
    ...current,
    ...patch,
    updatedAt: Date.now(),
  });
}

function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export interface ModulesPanelProps {
  settings: UserSettings;
}

export function ModulesPanel({ settings }: ModulesPanelProps) {
  const themeCtx = useOptionalTheme();
  const [pushState, setPushState] = useState<{ supported: boolean; publicKey: string | null }>({
    supported: false,
    publicKey: null,
  });
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const [restDraft, setRestDraft] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/push/status', { cache: 'no-store' });
        if (!res.ok || !active) return;
        const data = (await res.json()) as { supported?: boolean; publicKey?: string | null };
        if (active && data.supported) {
          setPushState({ supported: true, publicKey: data.publicKey ?? null });
        }
      } catch {
        // Keep hidden when offline or unsupported
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handlePreset(id: GoalPresetId) {
    await applyGoalPreset(id);
  }

  async function handleModuleToggle(key: keyof FeatureModules) {
    await updateSettings({
      modules: { ...settings.modules, [key]: !settings.modules[key] },
    });
  }

  async function handleEnableWebPush() {
    if (!pushState.supported || !pushState.publicKey) return;
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushMsg('This browser does not support Web Push notifications.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushMsg('Notification permission was declined.');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(pushState.publicKey),
      });
      const deviceId =
        window.localStorage.getItem('openlyft_device_id') ??
        `dev_${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem('openlyft_device_id', deviceId);
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, subscription: sub.toJSON() }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setPushSubscribed(true);
      setPushMsg('Background rest-timer push enabled for this device.');
    } catch (err) {
      setPushMsg(err instanceof Error ? err.message : 'Failed to enable Web Push.');
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
      {/* Preferences Card */}
      <section className="surface-glass-card rounded-xl p-5 flex flex-col justify-between gap-5">
        <div className="space-y-5">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-cobalt" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-foreground">Preferences</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          {themeCtx && (
            <div className="space-y-1.5 sm:col-span-2">
              <span className="text-xs text-muted-foreground">Appearance</span>
              <div
                role="group"
                aria-label="Appearance theme"
                className="flex gap-1 rounded-lg p-1 bg-surface-sub border border-border"
              >
                {(
                  [
                    ['dark', 'Dark', Moon],
                    ['light', 'Light', Sun],
                    ['system', 'Auto', Monitor],
                  ] as ReadonlyArray<readonly [Theme, string, React.ComponentType<{ className?: string }>]>
                ).map(([id, label, Icon]) => {
                  const active = themeCtx.theme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => themeCtx.setTheme(id)}
                      className={`touch-target flex-1 h-8 rounded-md px-2 text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                        active
                          ? 'bg-surface-elevated text-foreground font-semibold'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Weight Unit</span>
            <div
              role="group"
              aria-label="Weight unit"
              className="flex gap-1 rounded-lg p-1 bg-surface-sub border border-border"
            >
              {(['kg', 'lb'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={settings.weightUnit === u}
                  onClick={() =>
                    updateSettings({
                      weightUnit: u,
                      unitSystem: u === 'lb' ? 'imperial' : 'metric',
                    })
                  }
                  className={`touch-target flex-1 h-8 rounded-md text-xs font-medium uppercase transition-colors ${
                    settings.weightUnit === u
                      ? 'bg-surface-elevated text-foreground font-semibold'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Effort Scale</span>
            <div
              role="group"
              aria-label="Effort scale"
              className="flex gap-1 rounded-lg p-1 bg-surface-sub border border-border"
            >
              {(['rir', 'rpe'] as const).map((scale) => (
                <button
                  key={scale}
                  type="button"
                  aria-pressed={(settings.effortScale ?? 'rir') === scale}
                  onClick={() => updateSettings({ effortScale: scale })}
                  className={`touch-target flex-1 h-8 rounded-md text-xs font-medium uppercase transition-colors ${
                    (settings.effortScale ?? 'rir') === scale
                      ? 'bg-surface-elevated text-foreground font-semibold'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {scale}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Body Map Silhouette</span>
            <div
              role="group"
              aria-label="Body map silhouette"
              className="flex gap-1 rounded-lg p-1 bg-surface-sub border border-border"
            >
              {(['male', 'female'] as const).map((sex) => (
                <button
                  key={sex}
                  type="button"
                  aria-pressed={settings.bodyMapSex === sex}
                  onClick={() => updateSettings({ bodyMapSex: sex })}
                  className={`touch-target flex-1 h-8 rounded-md text-xs font-medium capitalize transition-colors ${
                    settings.bodyMapSex === sex
                      ? 'bg-surface-elevated text-foreground font-semibold'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {sex}
                </button>
              ))}
            </div>
          </div>

          <label className="space-y-1.5 block">
            <span className="text-xs text-muted-foreground block">Default Rest (sec)</span>
            <input
              type="number"
              min={15}
              max={600}
              step={15}
              value={restDraft ?? String(settings.defaultRestSec ?? 90)}
              onChange={(e) => {
                const raw = e.target.value;
                setRestDraft(raw);
                const n = Number(raw);
                if (raw.trim() !== '' && Number.isFinite(n) && n >= 15 && n <= 600) {
                  void updateSettings({ defaultRestSec: Math.round(n) });
                }
              }}
              onBlur={() => {
                if (restDraft !== null) {
                  const n = Number(restDraft);
                  if (Number.isFinite(n)) {
                    const clamped = Math.max(15, Math.min(600, Math.round(n)));
                    void updateSettings({ defaultRestSec: clamped });
                  }
                  setRestDraft(null);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
              }}
              className="liquid-input-well w-full h-10 rounded-lg px-3 text-xs text-foreground tabular-nums"
            />
          </label>
        </div>

        <div className="divide-y divide-border border-t border-border pt-1">
          <div className="flex items-center justify-between gap-3 py-3">
            <div>
              <div className="text-sm font-medium text-foreground">Keep Screen Awake</div>
              <div className="text-xs text-muted-foreground">Prevent screen dimming during active workouts</div>
            </div>
            <GlassSwitch
              ariaLabel="Keep Screen Awake"
              checked={settings.wakeLockEnabled}
              onChange={() => void updateSettings({ wakeLockEnabled: !settings.wakeLockEnabled })}
            />
          </div>

          <div className="flex items-center justify-between gap-3 py-3">
            <div>
              <div className="text-sm font-medium text-foreground">Respect Silent Switch</div>
              <div className="text-xs text-muted-foreground">Play gentle rest chimes without pausing music or podcasts</div>
            </div>
            <GlassSwitch
              ariaLabel="Respect Silent Switch"
              checked={settings.audioRespectSilentSwitch}
              onChange={() =>
                void updateSettings({ audioRespectSilentSwitch: !settings.audioRespectSilentSwitch })
              }
            />
          </div>

          <div className="flex items-center justify-between gap-3 py-3">
            <div>
              <div className="text-sm font-medium text-foreground">Smart Superset Scrolling</div>
              <div className="text-xs text-muted-foreground">Auto-scroll to the next exercise in a superset after completing a set</div>
            </div>
            <GlassSwitch
              ariaLabel="Smart Superset Scrolling"
              checked={settings.smartSupersetScroll ?? true}
              onChange={() =>
                void updateSettings({ smartSupersetScroll: !(settings.smartSupersetScroll ?? true) })
              }
            />
          </div>
        </div>
        </div>

        {pushState.supported && (
          <div className="rounded-lg border border-border bg-surface-sub p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2">
              <Bell className="h-4 w-4 text-cobalt mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="text-sm font-medium text-foreground">Background Web Push Rest Timer</div>
                <div className="text-xs text-muted-foreground">
                  Send a push alert when your rest timer finishes with the screen locked
                </div>
                {pushMsg && <div className="text-xs text-cobalt mt-1">{pushMsg}</div>}
              </div>
            </div>
            <button
              type="button"
              onClick={handleEnableWebPush}
              className="touch-target h-9 rounded-lg liquid-pill-primary px-3.5 text-xs font-semibold shrink-0"
            >
              {pushSubscribed ? 'Enabled' : 'Enable'}
            </button>
          </div>
        )}
      </section>

      {/* Training Modules Card */}
      <section className="surface-glass-card rounded-xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-cobalt" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">Training Modules</h2>
          </div>
          <span className="text-xs text-muted-foreground">
            {GOAL_PRESETS[settings.goalPreset]?.label ?? 'Custom'}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Training goal presets">
          {GOAL_PRESET_ORDER.map((id) => {
            const active = settings.goalPreset === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => handlePreset(id)}
                className={`touch-target h-8 rounded-lg px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'liquid-pill-primary'
                    : 'liquid-pill-glass text-muted-foreground hover:text-foreground'
                }`}
              >
                {PRESET_SHORT_LABELS[id]}
              </button>
            );
          })}
        </div>

        <div className="divide-y divide-border">
          {MODULE_META.map((mod) => (
            <div
              key={mod.key}
              className="flex items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-foreground">{mod.label}</div>
                <div className="text-xs text-muted-foreground">{mod.desc}</div>
              </div>
              <GlassSwitch
                ariaLabel={mod.label}
                checked={settings.modules[mod.key]}
                onChange={() => void handleModuleToggle(mod.key)}
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
