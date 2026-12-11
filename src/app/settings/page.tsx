'use client';

import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Dumbbell, HeartHandshake } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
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
      <div className="mx-auto max-w-3xl p-4 sm:p-6">
        <div className="surface-glass-card rounded-2xl p-6 text-sm text-muted-foreground">
          Loading settings…
        </div>
      </div>
    );
  }

  const activeGym = gymProfiles.find((g) => g.id === settings.activeGymId) ?? null;

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6 pb-28">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Customize modules, equipment profiles, offline sync, backups, and openSuite integration.
        </p>
      </header>

      <ModulesPanel settings={settings} />

      <section className="surface-glass-card rounded-2xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Dumbbell className="h-4 w-4 text-primary shrink-0" />
          <div>
            <h2 className="text-base font-semibold">Gym Equipment Profiles</h2>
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
          className="rounded-xl bg-muted/70 px-3.5 py-2 text-xs font-semibold hover:bg-muted shrink-0"
        >
          Manage Gyms
        </button>
      </section>

      <SyncPanel />
      <SuiteBridgePanel settings={settings} />
      <OfflineArtPanel />
      <WebdavPanel />
      <BackupPanel
        weightUnit={settings.weightUnit}
        onOpenImportWizard={() => setImportOpen(true)}
      />

      <footer className="surface-glass-card rounded-2xl p-4 space-y-1.5 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <HeartHandshake className="h-4 w-4 text-primary" />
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
