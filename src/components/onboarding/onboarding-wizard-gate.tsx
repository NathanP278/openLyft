'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  shouldAutoOpenOnboarding,
  subscribeOpenOnboardingWizard,
} from '@/lib/onboarding/onboarding';
import { isTestEnvironment } from '@/lib/motion';
import { OnboardingWizard } from './onboarding-wizard';

export interface OnboardingWizardGateProps {
  initialSyncDone: boolean;
  forceAutoOpen?: boolean;
}

export function OnboardingWizardGate({
  initialSyncDone,
  forceAutoOpen = false,
}: OnboardingWizardGateProps): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  const [isRerun, setIsRerun] = useState(false);
  const evaluatedRef = useRef(false);

  useEffect(() => {
    return subscribeOpenOnboardingWizard(() => {
      setIsRerun(true);
      setOpen(true);
    });
  }, []);

  useEffect(() => {
    if (!initialSyncDone || evaluatedRef.current) return;
    if (isTestEnvironment() && !forceAutoOpen) {
      evaluatedRef.current = true;
      return;
    }

    let cancelled = false;

    void shouldAutoOpenOnboarding()
      .then((shouldOpen) => {
        if (cancelled) return;
        evaluatedRef.current = true;
        if (shouldOpen) {
          setIsRerun(false);
          setOpen(true);
        }
      })
      .catch(() => {
        // Non-fatal if IndexedDB is temporarily unavailable
      });

    return () => {
      cancelled = true;
    };
  }, [initialSyncDone, forceAutoOpen]);

  if (!open) return null;

  return (
    <OnboardingWizard
      open={open}
      isRerun={isRerun}
      onClose={() => setOpen(false)}
    />
  );
}
