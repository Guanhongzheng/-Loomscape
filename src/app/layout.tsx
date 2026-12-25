import type { CSSProperties } from 'react';
import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import './globals.css';
import { Toaster } from '@/components/ui/toast';
import { ServiceWorker } from '@/components/service-worker';
import { MotionProvider } from '@/components/motion-provider';
import { CursorMode } from '@/components/cursor/cursor-mode';
import { PaletteBoot } from '@/components/palette/palette-boot';
import { LocalDataBoot } from '@/components/local-data-boot';
import { PreferenceBoot } from '@/components/preference-boot';
import { NetworkLedgerBoot } from '@/components/network-ledger-boot';
import { SpotlightTracker } from '@/components/ui/spotlight';
import { ConfirmHost } from '@/components/ui/confirm-dialog';
import {
  PALETTE_COOKIE,
  paletteById,
  paletteVars,
  resolvePaletteId,
  tripletToHex,
} from '@/lib/palette';
import { PREFERENCE_COOKIE, readPreferences } from '@/lib/preferences';

export const metadata: Metadata = {
  title: {
    default: '织境 Loomscape · 本地优先的多模态工作台',
    template: '%s · 织境',
  },
  description:
    '文本、图像、影像、声音、故事与对话在同一条时间线上；作品留在本机，登录后社交随账号跨设备同步。',
  applicationName: 'Loomscape',
  authors: [{ name: 'Loomscape' }],
  keywords: [
    '创意工具',
    '工作台',
    '多模态',
    '本地模型',
    'AI 光标',
    '云端社交',
    'RAG',
    'Loomscape',
  ],
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: '织境 Loomscape · 本地优先的多模态工作台',
    description:
      '文本、图像、影像、声音、故事与对话在同一条时间线上；作品留在本机，云端账号让社交随设备同行。',
    type: 'website',
  },
};

export async function generateViewport(): Promise<Viewport> {
  const paletteId = resolvePaletteId((await cookies()).get(PALETTE_COOKIE)?.value);
  return {
    themeColor: tripletToHex(paletteById(paletteId).night.bg),
    width: 'device-width',
    initialScale: 1,
  };
}

/**
 * Every route renders per request. The CSP nonce is generated in middleware,
 * and a page built at build time would ship scripts without it — the browser
 * would then refuse to run them. This is the price of dropping
 * `'unsafe-inline'` from `script-src`.
 */
export const dynamic = 'force-dynamic';

/**
 * A production worker can stay registered on the same origin when the server
 * is switched back to `next dev`. Its cache-first `_next/static` handler then
 * serves older chunks and the dev runtime crashes while resolving a module
 * (`Cannot read properties of undefined (reading 'call')`). This runs before
 * the app bundle: unregister our worker, drop only the shell/asset caches, and
 * reload once so the document is no longer controlled. Model weights live in
 * `transformers-cache` and are deliberately left alone.
 */
const DEV_SW_CLEANUP = `
(function () {
  if (!('serviceWorker' in navigator)) return;
  var KEY = 'loomscape:dev-sw-cleaned';
  var controller = navigator.serviceWorker.controller;
  var ours = false;
  try {
    ours = Boolean(controller) && new URL(controller.scriptURL).pathname === '/sw.js';
  } catch (error) {
    ours = false;
  }

  var clean = navigator.serviceWorker.getRegistrations().then(function (registrations) {
    return Promise.all(
      registrations.map(function (registration) {
        var worker = registration.active || registration.waiting || registration.installing;
        var pathname = '';
        try {
          pathname = worker ? new URL(worker.scriptURL).pathname : '';
        } catch (error) {
          pathname = '';
        }
        if (pathname !== '/sw.js') return false;
        return registration.unregister().then(function (ok) {
          return ok;
        }).catch(function () {
          return false;
        });
      })
    );
  }).then(function () {
    if (!('caches' in window)) return;
    return caches.keys().then(function (names) {
      var oursCaches = names.filter(function (name) {
        return name.indexOf('loomscape-shell-') === 0 || name.indexOf('loomscape-assets-') === 0;
      });
      return Promise.all(oursCaches.map(function (name) { return caches.delete(name); }));
    });
  });

  clean.then(function () {
    if (!ours) {
      try { sessionStorage.removeItem(KEY); } catch (error) {}
      return;
    }
    var seen = false;
    try { seen = sessionStorage.getItem(KEY) === '1'; } catch (error) {}
    if (seen) return;
    try { sessionStorage.setItem(KEY, '1'); } catch (error) {}
    window.location.reload();
  }).catch(function () {});
})();
`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const requestCookies = await cookies();
  const nonce =
    process.env.NODE_ENV === 'development'
      ? requestHeaders.get('x-nonce') ?? undefined
      : undefined;
  const paletteId = resolvePaletteId(requestCookies.get(PALETTE_COOKIE)?.value);
  const paletteStyle = paletteVars(paletteById(paletteId)) as CSSProperties;
  const preferences = readPreferences(requestCookies.get(PREFERENCE_COOKIE)?.value);

  return (
    <html
      lang="zh-CN"
      data-palette={paletteId}
      data-low-power={preferences.lowPower ? 'true' : undefined}
      data-local-only={preferences.localOnly ? 'true' : undefined}
      style={paletteStyle}
    >
      <body className="min-h-[100dvh] font-sans antialiased">
        {process.env.NODE_ENV === 'development' ? (
          <script
            nonce={nonce}
            // The browser hides the nonce attribute after executing the
            // script, so hydration would otherwise report a false mismatch.
            suppressHydrationWarning
            // The string is a static constant declared above; no request data
            // enters it. The nonce keeps the root CSP policy without holes.
            dangerouslySetInnerHTML={{ __html: DEV_SW_CLEANUP }}
          />
        ) : null}
        <MotionProvider>
          {children}
          <CursorMode />
          <Toaster />
          <PaletteBoot />
          <LocalDataBoot />
          <PreferenceBoot />
          <NetworkLedgerBoot />
          <SpotlightTracker />
          <ConfirmHost />
        </MotionProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
