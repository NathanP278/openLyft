import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { ThemeProvider } from '@/components/theme/theme-provider';
import { RuntimeConfigProvider } from '@/components/config/runtime-config-provider';
import { PwaRegister } from '@/components/shell/pwa-register';
import { VisualViewportSync } from '@/components/shell/visual-viewport-sync';
import { AppBootGate } from '@/components/shell/app-boot-gate';
import { AppShell } from '@/components/shell/app-shell';
import { isServerLocalOnlyEnv } from '@/lib/config/local-only';
import './globals.css';
import './boot-splash.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'openLyft — Offline-First Strength & Hypertrophy Tracker',
  description:
    '100% free, offline-first strength and hypertrophy training PWA with Liquid Glass precision, 21-muscle recovery maps, and progressive disclosure.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'openLyft',
  },
  formatDetection: {
    telephone: false,
    date: false,
    email: false,
    address: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#1e2229' },
    { media: '(prefers-color-scheme: light)', color: '#f2f4f8' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const serverLocalOnly = isServerLocalOnlyEnv();

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <ThemeProvider defaultTheme="dark">
          <RuntimeConfigProvider serverLocalOnly={serverLocalOnly}>
            <PwaRegister />
            <VisualViewportSync />
            <AppBootGate>
              <AppShell>{children}</AppShell>
            </AppBootGate>
          </RuntimeConfigProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
