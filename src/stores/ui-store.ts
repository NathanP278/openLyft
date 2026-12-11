'use client';

import { create } from 'zustand';

export type UiSheetId =
  | 'quick-start'
  | 'exercise-picker'
  | 'routine-editor'
  | 'gym-profile'
  | 'import'
  | (string & {});

export interface UndoToastItem {
  id: string;
  message: string;
  onUndo: () => void | Promise<void>;
}

interface UiStoreState {
  activeSheet: UiSheetId | null;
  undoToast: UndoToastItem | null;
  isCommandPaletteOpen: boolean;
  setActiveSheet: (sheet: UiSheetId | null) => void;
  showUndoToast: (message: string, onUndo: () => void | Promise<void>) => void;
  dismissUndoToast: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  activeSheet: null,
  undoToast: null,
  isCommandPaletteOpen: false,
  setActiveSheet: (sheet) => set({ activeSheet: sheet }),
  showUndoToast: (message, onUndo) =>
    set({
      undoToast: {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        message,
        onUndo,
      },
    }),
  dismissUndoToast: () => set({ undoToast: null }),
  setCommandPaletteOpen: (open) => set({ isCommandPaletteOpen: open }),
}));
