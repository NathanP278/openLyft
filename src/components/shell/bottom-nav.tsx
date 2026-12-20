'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import {
  LayoutGrid,
  ScrollText,
  ClipboardList,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { SPRING_PILL, triggerHaptic, usePillLayoutId } from '@/lib/motion';

export interface BottomNavProps {
  onQuickStart?: () => void;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS_LEFT: NavItem[] = [
  { label: 'Home', href: '/', icon: LayoutGrid },
  { label: 'Sessions', href: '/sessions', icon: ScrollText },
];

const NAV_ITEMS_RIGHT: NavItem[] = [
  { label: 'Routines', href: '/routines', icon: ClipboardList },
  { label: 'Stats', href: '/stats', icon: TrendingUp },
];

export function BottomNav({ onQuickStart }: BottomNavProps) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const pillLayoutId = usePillLayoutId('bottom-nav-active-pill');

  // Hide cleanly during distraction-free active workout stage
  if (pathname === '/workout' || pathname.startsWith('/workout/')) {
    return null;
  }

  const isItemActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const handleQuickStart = () => {
    triggerHaptic(10);
    if (onQuickStart) {
      onQuickStart();
    } else {
      router.push('/workout');
    }
  };

  const renderNavLink = (item: NavItem) => {
    const Icon = item.icon;
    const active = isItemActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => triggerHaptic(8)}
        className={`touch-target tactile-press relative flex flex-col items-center justify-center flex-1 min-w-0 min-h-[44px] py-1.5 rounded-lg ${
          active
            ? 'text-foreground font-semibold'
            : 'text-muted-foreground hover:text-foreground'
        }`}
        aria-current={active ? 'page' : undefined}
      >
        <span className="relative flex items-center justify-center w-11 h-7 rounded-lg mb-0.5">
          {active && (
            <motion.span
              layoutId={pillLayoutId}
              transition={SPRING_PILL}
              aria-hidden="true"
              className="absolute inset-0 rounded-lg bg-surface-elevated border border-border-focus/60"
            />
          )}
          <Icon
            aria-hidden="true"
            className={`relative z-10 w-[18px] h-[18px] ${
              active ? 'text-cobalt stroke-[2]' : 'stroke-[1.75]'
            }`}
          />
        </span>
        <span className="text-[11px] tracking-tight whitespace-nowrap">
          {item.label}
        </span>
      </Link>
    );
  };

  return (
    <div className="mobile-bottom-chrome fixed bottom-0 left-0 right-0 z-30 pointer-events-none lg:hidden bg-gradient-to-t from-background/95 via-background/60 to-transparent pt-4">
      <div className="pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-1 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-6">
        <nav
          data-testid="bottom-nav"
          aria-label="Bottom Navigation"
          className="pointer-events-auto max-w-2xl mx-auto border border-border surface-floating-bar rounded-2xl"
        >
          <div className="h-[60px] px-2 sm:px-3.5 flex items-center justify-between gap-1">
            <div className="flex items-center gap-0.5 flex-1 justify-around min-w-0">
              {NAV_ITEMS_LEFT.map(renderNavLink)}
            </div>

            <div className="px-2 sm:px-3 shrink-0">
              <button
                type="button"
                onClick={handleQuickStart}
                aria-label="Quick start workout"
                className="touch-target w-11 h-11 rounded-xl liquid-pill-primary flex items-center justify-center"
              >
                <Plus
                  className="w-5 h-5 stroke-[2.25]"
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="flex items-center gap-0.5 flex-1 justify-around min-w-0">
              {NAV_ITEMS_RIGHT.map(renderNavLink)}
            </div>
          </div>
        </nav>
      </div>
    </div>
  );
}
