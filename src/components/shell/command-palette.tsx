'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  ClipboardList,
  Dumbbell,
  LayoutGrid,
  Monitor,
  Moon,
  Play,
  ScrollText,
  Search,
  Settings,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import { useUiStore } from '@/stores/ui-store';
import { useOptionalTheme } from '@/components/theme/theme-provider';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  DIALOG_PANEL_VARIANTS,
  OVERLAY_BACKDROP_VARIANTS,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';

interface PaletteAction {
  id: string;
  label: string;
  section: 'Navigate' | 'Actions' | 'Appearance';
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export function CommandPalette() {
  const router = useRouter();
  const isOpen = useUiStore((s) => s.isCommandPaletteOpen);
  const setOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const themeCtx = useOptionalTheme();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleClose = () => {
    setOpen(false);
    setQuery('');
    setActiveIndex(0);
  };

  const dialogRef = useDialogA11y(isOpen, handleClose, {
    initialFocusRef: inputRef,
  });

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        triggerHaptic(6);
        setOpen(!useUiStore.getState().isCommandPaletteOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);

  const actions = useMemo<PaletteAction[]>(() => {
    const navigate = (href: string) => () => {
      handleClose();
      router.push(href);
    };

    const items: PaletteAction[] = [
      {
        id: 'go-home',
        label: 'Home',
        section: 'Navigate',
        keywords: 'dashboard start overview today',
        icon: LayoutGrid,
        run: navigate('/'),
      },
      {
        id: 'go-sessions',
        label: 'Sessions',
        section: 'Navigate',
        keywords: 'history feed log workouts past recap prs',
        icon: ScrollText,
        run: navigate('/sessions'),
      },
      {
        id: 'go-routines',
        label: 'Routines & Schedule',
        section: 'Navigate',
        keywords: 'splits templates programs rotation weekly',
        icon: ClipboardList,
        run: navigate('/routines'),
      },
      {
        id: 'go-stats',
        label: 'Stats & Recovery',
        section: 'Navigate',
        keywords: 'progress reports monthly body weight recovery acwr prs',
        icon: TrendingUp,
        run: navigate('/stats'),
      },
      {
        id: 'go-exercises',
        label: 'Exercise Library',
        section: 'Navigate',
        keywords: 'catalog movements muscles calisthenics ladders',
        icon: Dumbbell,
        run: navigate('/exercises'),
      },
      {
        id: 'go-settings',
        label: 'Settings',
        section: 'Navigate',
        keywords: 'preferences units modules sync backup webdav gyms',
        icon: Settings,
        run: navigate('/settings'),
      },
      {
        id: 'act-workout',
        label: 'Open Active Workout Stage',
        section: 'Actions',
        keywords: 'lift start session freestyle resume',
        icon: Play,
        run: navigate('/workout'),
      },
    ];

    if (themeCtx) {
      items.push(
        {
          id: 'theme-dark',
          label: 'Switch to Dark Theme',
          section: 'Appearance',
          keywords: 'dark mode night gym slate',
          icon: Moon,
          run: () => {
            themeCtx.setTheme('dark');
            handleClose();
          },
        },
        {
          id: 'theme-light',
          label: 'Switch to Light Theme',
          section: 'Appearance',
          keywords: 'light mode daylight bright',
          icon: Sun,
          run: () => {
            themeCtx.setTheme('light');
            handleClose();
          },
        },
        {
          id: 'theme-system',
          label: 'Use System Theme',
          section: 'Appearance',
          keywords: 'auto os system preference',
          icon: Monitor,
          run: () => {
            themeCtx.setTheme('system');
            handleClose();
          },
        },
      );
    }

    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, themeCtx]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.section.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q),
    );
  }, [actions, query]);

  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length === 0 ? 0 : (i + 1) % filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) =>
        filtered.length === 0 ? 0 : (i - 1 + filtered.length) % filtered.length,
      );
    } else if (e.key === 'Enter' && filtered[safeIndex]) {
      e.preventDefault();
      triggerHaptic(8);
      filtered[safeIndex].run();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Command Menu"
          data-testid="command-palette"
          variants={OVERLAY_BACKDROP_VARIANTS}
          initial={isTestEnvironment() ? false : 'hidden'}
          animate="visible"
          exit={isTestEnvironment() ? undefined : 'hidden'}
          className="modal-viewport-overlay fixed inset-0 z-[60] flex items-start justify-center pt-[12vh] px-4 bg-[var(--surface-scrim)]"
          onClick={handleClose}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            variants={DIALOG_PANEL_VARIANTS}
            initial={isTestEnvironment() ? false : 'hidden'}
            animate="visible"
            exit={isTestEnvironment() ? undefined : 'hidden'}
            onClick={(e) => e.stopPropagation()}
            className="surface-elevated-sheet w-full max-w-lg rounded-xl overflow-hidden"
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border">
              <Search className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleInputKeyDown}
                placeholder="Jump to a route, action, or theme..."
                aria-label="Search commands"
                className="bg-transparent flex-1 text-sm text-foreground placeholder:text-muted-foreground rounded-md"
              />
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close command menu"
                className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-[52dvh] overflow-y-auto p-2 space-y-0.5">
              {filtered.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                  No matching commands for &ldquo;{query}&rdquo;.
                </p>
              ) : (
                filtered.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === safeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        triggerHaptic(8);
                        item.run();
                      }}
                      className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between gap-3 transition-colors ${
                        active
                          ? 'bg-surface-elevated text-foreground'
                          : 'text-foreground/90 hover:bg-surface-elevated/60'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 text-cobalt shrink-0" aria-hidden="true" />
                        <span className="text-sm font-medium truncate">{item.label}</span>
                      </span>
                      <span className="text-[11px] text-muted-foreground shrink-0">
                        {item.section}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2 border-t border-border/50 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>↑↓ navigate · Enter run</span>
              <span>Esc close</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
