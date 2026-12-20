'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'motion/react';
import {
  LayoutGrid,
  ScrollText,
  ClipboardList,
  TrendingUp,
  Dumbbell,
  Settings,
} from 'lucide-react';
import { SPRING_PILL, triggerHaptic, usePillLayoutId } from '@/lib/motion';

export interface DesktopSidebarProps {
  onQuickStart?: () => void;
}

interface SidebarNavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV_ITEMS: SidebarNavItem[] = [
  { label: 'Home', href: '/', icon: LayoutGrid },
  { label: 'Sessions', href: '/sessions', icon: ScrollText },
  { label: 'Routines', href: '/routines', icon: ClipboardList },
  { label: 'Exercises', href: '/exercises', icon: Dumbbell },
  { label: 'Stats', href: '/stats', icon: TrendingUp },
];

const SECONDARY_NAV_ITEMS: SidebarNavItem[] = [
  { label: 'Settings', href: '/settings', icon: Settings },
];

export function DesktopSidebar({ onQuickStart: _onQuickStart }: DesktopSidebarProps) {
  void _onQuickStart;
  const pathname = usePathname() ?? '/';
  const pillLayoutId = usePillLayoutId('desktop-sidebar-active-pill');

  const isItemActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const renderItem = (item: SidebarNavItem) => {
    const Icon = item.icon;
    const active = isItemActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => triggerHaptic(6)}
        aria-current={active ? 'page' : undefined}
        className={`relative tactile-press flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors ${
          active
            ? 'text-foreground font-semibold'
            : 'text-muted-foreground hover:text-foreground hover:bg-surface-elevated/60 font-medium'
        }`}
      >
        {active ? (
          <motion.span
            layoutId={pillLayoutId}
            transition={SPRING_PILL}
            aria-hidden="true"
            className="absolute inset-0 rounded-lg bg-surface-elevated border border-border-focus/50"
          />
        ) : null}
        <Icon
          aria-hidden="true"
          className={`relative z-10 w-4 h-4 shrink-0 transition-colors duration-150 ${
            active ? 'text-cobalt stroke-[2]' : 'stroke-[1.75]'
          }`}
        />
        <span className="relative z-10 truncate">{item.label}</span>
      </Link>
    );
  };

  return (
    <aside
      data-testid="desktop-sidebar"
      aria-label="Primary Navigation"
      className="hidden lg:flex lg:flex-col lg:w-[232px] lg:shrink-0 lg:sticky lg:top-0 lg:h-dvh bg-[var(--surface-sidebar)] border-r border-border justify-between"
    >
      <div className="flex flex-col min-h-0">
        {/* Brand header aligned to 56px top bar */}
        <div className="h-14 border-b border-border px-4 flex items-center shrink-0">
          <Link
            href="/"
            onClick={() => triggerHaptic(6)}
            className="flex items-center gap-2.5 min-w-0 rounded-lg py-1 pr-2 hover:opacity-90 transition-opacity"
          >
            <span className="w-7 h-7 rounded-lg bg-cobalt text-primary-foreground flex items-center justify-center text-xs font-bold tracking-tight shrink-0">
              oL
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight text-foreground leading-none">
                openLyft
              </div>
              <div className="text-[11px] font-medium text-muted-foreground mt-0.5 truncate">
                Strength Log
              </div>
            </div>
          </Link>
        </div>

        {/* Navigation */}
        <nav aria-label="Sidebar Navigation" className="p-3 space-y-3 overflow-y-auto">
          <div className="space-y-0.5">{PRIMARY_NAV_ITEMS.map(renderItem)}</div>
          <div className="border-t border-border pt-3 space-y-0.5">
            {SECONDARY_NAV_ITEMS.map(renderItem)}
          </div>
        </nav>
      </div>

      {/* Quiet Footer */}
      <div className="border-t border-border px-4 py-3 text-[11px] text-muted-foreground">
        <span>Offline-first PWA</span>
      </div>
    </aside>
  );
}
