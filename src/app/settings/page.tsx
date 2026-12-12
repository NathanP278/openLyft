'use client';

import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Dumbbell, HeartHandshake, Sparkles } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { openOnboardingWizard } from '@/lib/onboarding/onboarding';
import { ensureDefaultSettings } from '@/lib/settings/modules';
import { ModulesPanel } from '@/components/settings/modules-panel';
import { SyncPanel } from '@/components/settings/sync-panel';
import { SuiteBridgePanel } from '@/components/settings/suite-bridge-panel';
import { OfflineArtPanel } from '@/components/settings/offline-art-panel';
import { WebdavPanel } from '@/components/settings/webdav-panel';
import { BackupPanel } from '@/components/settings/backup-panel';
import { GymProfileSheet } from '@/components/settings/gym-profile-sheet';
import { ImportWizardSheet } from '@/components/settings/import-wizard-sheet';

export default function SettingsPage() {
  const settings = useLiveQuery(() => db.userSettings.get('active'));
  const gymProfiles = useLiveQuery(() => db.gymProfiles.toArray(), [], []);
  const [gymSheetOpen, setGymSheetOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    void ensureDefaultSettings();
  }, []);

  if (!settings) {
    return (
      <div className="px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
        <div className="surface-glass-card rounded-3xl p-6 text-sm text-muted-foreground">
          Loading settings…
        </div>
      </div>
    );
  }

  const activeGym = gymProfiles.find((g) => g.id === settings.activeGymId) ?? null;

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Settings</h1>
          <p className="text-xs text-muted-foreground">
            Customize training modules, appearance, equipment profiles, sync, and backups.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openOnboardingWizard()}
          className="touch-target tactile-press inline-flex items-center gap-1.5 rounded-full liquid-pill-glass px-4 py-2 text-xs font-semibold text-foreground shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5 text-cobalt" aria-hidden="true" />
          <span>Run Setup Wizard</span>
        </button>
      </header>

      <ModulesPanel settings={settings} />

      <section className="surface-glass-card rounded-3xl p-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Dumbbell className="h-4 w-4 text-cobalt shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">Gym Equipment Profiles</h2>
            <p className="text-xs text-muted-foreground">
              {activeGym
                ? `Active: ${activeGym.name} (${activeGym.plateUnit.toUpperCase()} plates)`
                : `${gymProfiles.length} saved profile(s) · Default plates`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setGymSheetOpen(true)}
          className="touch-target rounded-full liquid-pill-glass px-4 py-2 text-xs font-semibold text-foreground shrink-0"
        >
          Manage Gyms
        </button>
      </section>

      <div className="space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-1">
          Sync, Offline &amp; Data Portability
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <SyncPanel />
          <OfflineArtPanel />
          <SuiteBridgePanel settings={settings} />
          <WebdavPanel />
        </div>
        <BackupPanel
          weightUnit={settings.weightUnit}
          onOpenImportWizard={() => setImportOpen(true)}
        />
      </div>

      <footer className="surface-glass-card rounded-3xl p-5 space-y-1.5 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <HeartHandshake className="h-4 w-4 text-cobalt" aria-hidden="true" />
          <span>openLyft · GNU AGPL-3.0-or-later</span>
        </div>
        <p>
          Built as a sibling PWA to <strong>openCalory</strong>, with deep gratitude and attribution
          to <strong>DuarteSantos8/openGym</strong> (AGPL-3.0), <strong>InlitX/GymMane</strong>{' '}
          (GPL-3.0), <strong>Everkinetic / Open Exercise Art</strong> (CC BY-SA 4.0), and{' '}
          <strong>MuscleMap</strong> (MIT).
        </p>
      </footer>

      {gymSheetOpen && <GymProfileSheet open={gymSheetOpen} onClose={() => setGymSheetOpen(false)} />}
      {importOpen && <ImportWizardSheet open={importOpen} onClose={() => setImportOpen(false)} />}
    </div>
  );
}
