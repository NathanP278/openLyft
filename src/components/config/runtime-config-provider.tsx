'use client';

import React, { useEffect } from 'react';
import {
  isServerLocalOnlyLocked,
  setServerLocalOnlyFlag,
} from '@/lib/config/local-only';

export function RuntimeConfigProvider({
  serverLocalOnly,
  children,
}: {
  serverLocalOnly: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  if (isServerLocalOnlyLocked() !== serverLocalOnly) {
    setServerLocalOnlyFlag(serverLocalOnly);
  }

  useEffect(() => {
    setServerLocalOnlyFlag(serverLocalOnly);
  }, [serverLocalOnly]);

  return <>{children}</>;
}
