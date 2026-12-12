'use client';

import React, { useEffect, useState } from 'react';
import {
  seedServerLocalOnlyFlag,
  setServerLocalOnlyFlag,
} from '@/lib/config/local-only';

export function RuntimeConfigProvider({
  serverLocalOnly,
  children,
}: {
  serverLocalOnly: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  useState(() => {
    seedServerLocalOnlyFlag(serverLocalOnly);
    return true;
  });

  useEffect(() => {
    setServerLocalOnlyFlag(serverLocalOnly);
  }, [serverLocalOnly]);

  return <>{children}</>;
}
