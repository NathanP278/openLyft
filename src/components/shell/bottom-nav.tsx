'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import {
  LayoutGrid,
  ClipboardList,
  Plus,
  TrendingUp,
  Dumbbell,
} from 'lucide-react';
import { SPRING_PILL, SPRING_SNAPPY, triggerHaptic } from '@/lib/motion';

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
  { label: 'Routines', href: '/routines', icon: ClipboardList },
];

const NAV_ITEMS_RIGHT: NavItem[] = [
  { label: 'Stats', href: '/stats', icon: TrendingUp },
  { label: 'Exercises', href: '/exercises', icon: Dumbbell },
];

export function BottomNav({ onQuickStart }: BottomNavProps) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();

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
        className={`touch-target tactile-press relative flex flex-col items-center justify-center flex-1 min-w-0 min-h-[44px] py-1.5 rounded-full ${
          active
            ? 'text-foreground font-semibold'
            : 'text-muted-foreground hover:text-foreground'
        }`}
        aria-current={active ? 'page' : undefined}
      >
        <span className="relative flex items-center justify-center w-12 h-7 rounded-full mb-0.5">
          {active && (
            <motion.span
              layoutId="bottom-nav-active-pill"
              transition={SPRING_PILL}
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-foreground/14 border border-border-focus liquid-glass-active-pill"
            />
          )}
          <Icon
            aria-hidden="true"
            className={`relative z-10 w-[19px] h-[19px] transition-transform duration-200 ${
              active ? 'stroke-[2.25] scale-110' : 'stroke-[1.75]'
            }`}
          />
        </span>
        <span className="text-[10px] sm:text-[11px] tracking-tight whitespace-nowrap">
          {item.label}
        </span>
      </Link>
    );
  };

  return (
    <div
      style={{ viewTransitionName: 'bottom-chrome' }}
      className="mobile-bottom-chrome fixed bottom-0 left-0 right-0 z-40 pointer-events-none lg:hidden bg-gradient-to-t from-background/92 via-background/55 to-transparent pt-5"
    >
      <div className="pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-1 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-6">
        <nav
          data-testid="bottom-nav"
          aria-label="Bottom Navigation"
          className="pointer-events-auto max-w-2xl mx-auto border border-border surface-floating-bar rounded-full"
        >
          <div className="h-[62px] px-2.5 sm:px-4 flex items-center justify-between gap-1">
            <div className="flex items-center gap-0.5 flex-1 justify-around min-w-0">
              {NAV_ITEMS_LEFT.map(renderNavLink)}
            </div>

            <div className="px-2 sm:px-4 shrink-0">
              <motion.button
                type="button"
                onClick={handleQuickStart}
                aria-label="Quick start workout"
                whileHover={{ scale: 1.05, y: -1.5 }}
                whileTap={{ scale: 0.93 }}
                transition={SPRING_SNAPPY}
                className="group touch-target w-11 h-11 rounded-full liquid-pill-primary flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
              >
                <Plus
                  className="w-5 h-5 stroke-[2.5] transition-transform duration-300 group-hover:rotate-90"
                  aria-hidden="true"
                />
              </motion.button>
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
