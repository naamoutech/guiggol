import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { I18nProvider } from '../lib/i18n';
import { ThemeProvider, THEME_BOOT } from '../lib/theme';
import { Boot } from './boot';
// Polices hébergées par l'appli (D-086) : aucun appel à un service externe, chargement rapide partout (y compris là où ces services sont bloqués).
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/playfair-display/500.css';
import '@fontsource/playfair-display/600.css';
import '@fontsource/playfair-display/500-italic.css';
import '@fontsource/dancing-script/500.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'GUIGGOL', description: "L'amour se construit à deux.", manifest: '/manifest.webmanifest',
  icons: { icon: [{ url: '/icons/icon-32.png', sizes: '32x32' }, { url: '/icons/icon.svg', type: 'image/svg+xml' }], apple: '/icons/icon-180.png' },
  appleWebApp: { capable: true, title: 'GUIGGOL', statusBarStyle: 'default' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#4A1232' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" data-theme="lavande" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body><ThemeProvider><I18nProvider><Boot />{children}</I18nProvider></ThemeProvider></body>
    </html>
  );
}
