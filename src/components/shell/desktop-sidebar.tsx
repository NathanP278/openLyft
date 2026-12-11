'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import {
  LayoutGrid,
  ClipboardList,
  TrendingUp,
  Dumbbell,
  Settings,
  Plus,
} from 'lucide-react';
import { useUiStore } from '@/stores/ui-store';
import { SPRING_PILL, SPRING_SNAPPY, triggerHaptic } from '@/lib/motion';

export interface DesktopSidebarProps {
  onQuickStart?: () => void;
}

interface SidebarNavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SIDEBAR_ITEMS: SidebarNavItem[] = [
  { label: 'Home', href: '/', icon: LayoutGrid },
  { label: 'Routines', href: '/routines', icon: ClipboardList },
  { label: 'Stats', href: '/stats', icon: TrendingUp },
  { label: 'Exercises', href: '/exercises', icon: Dumbbell },
  { label: 'Settings', href: '/settings', icon: Settings },
];

export function DesktopSidebar({ onQuickStart }: DesktopSidebarProps) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const setCommandPaletteOpen = useUiStore((s) => s.setCommandPaletteOpen);

  const isItemActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const handleStartWorkout = () => {
    triggerHaptic(10);
    if (onQuickStart) {
      onQuickStart();
    } else {
      router.push('/workout');
    }
  };

  return (
    <aside
      data-testid="desktop-sidebar"
      aria-label="Primary Navigation"
      style={{ viewTransitionName: 'desktop-sidebar' }}
      className="hidden lg:flex lg:flex-col lg:w-[228px] lg:shrink-0 lg:sticky lg:top-3 lg:m-3 lg:h-[calc(100dvh-1.5rem)] rounded-3xl surface-floating-bar px-3.5 py-5 justify-between gap-5"
    >
      <div className="space-y-5">
        {/* Brand */}
        <Link
          href="/"
          onClick={() => triggerHaptic(6)}
          className="group flex items-center gap-2.5 px-2 py-1.5 rounded-2xl hover:bg-surface-sub/60 transition-colors"
        >
          <span className="w-8 h-8 rounded-full liquid-pill-primary flex items-center justify-center text-xs font-bold tracking-tight shrink-0 transition-transform duration-300 group-hover:scale-105">
            oL
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-foreground leading-none">
              openLyft
            </div>
            <div className="text-[11px] text-foreground/75 mt-0.5 truncate">
              Strength Cockpit
            </div>
          </div>
        </Link>

        {/* Primary Start Workout CTA */}
        <motion.button
          type="button"
          onClick={handleStartWorkout}
          whileHover={{ scale: 1.02, y: -1 }}
          whileTap={{ scale: 0.96 }}
          transition={SPRING_SNAPPY}
          aria-label="Start Workout"
          className="group w-full h-10 px-4 rounded-full liquid-pill-primary text-xs font-semibold flex items-center justify-center gap-2"
        >
          <Plus
            className="w-4 h-4 stroke-[2.5] transition-transform duration-300 group-hover:rotate-90"
            aria-hidden="true"
          />
          <span>Start Workout</span>
        </motion.button>

        {/* Navigation Links with Shared-Element Gliding Active Pill */}
        <nav aria-label="Sidebar Navigation" className="space-y-1">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => triggerHaptic(6)}
                aria-current={active ? 'page' : undefined}
                className={`relative tactile-press flex items-center gap-2.5 px-3.5 py-2.5 rounded-full text-sm transition-colors ${
                  active
                    ? 'text-foreground font-semibold'
                    : 'text-muted-foreground hover:text-foreground hover:bg-surface-sub/55 font-medium'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="desktop-sidebar-active-pill"
                    transition={SPRING_PILL}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-foreground/12 border border-border-focus liquid-glass-active-pill"
                  />
                )}
                <Icon
                  aria-hidden="true"
                  className={`relative z-10 w-[18px] h-[18px] shrink-0 transition-transform duration-200 ${
                    active ? 'stroke-[2.25] scale-105' : 'stroke-[1.75]'
                  }`}
                />
                <span className="relative z-10 truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Command Palette Shortcut Footer */}
      <motion.button
        type="button"
        onClick={() => {
          triggerHaptic(6);
          setCommandPaletteOpen(true);
        }}
        whileHover={{ scale: 1.02, y: -1 }}
        whileTap={{ scale: 0.96 }}
        transition={SPRING_SNAPPY}
        className="touch-target w-full min-h-[40px] px-3.5 py-2 rounded-full liquid-pill-glass text-xs text-muted-foreground hover:text-foreground flex items-center justify-between"
      >
        <span>Command Menu</span>
        <span className="font-mono text-[11px]">⌘K</span>
      </motion.button>
    </aside>
  );
}
