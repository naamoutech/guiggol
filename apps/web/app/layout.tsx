import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { I18nProvider } from '../lib/i18n';
import { ThemeProvider, THEME_BOOT } from '../lib/theme';
import { Boot } from './boot';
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
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,500;0,600;1,500&display=swap" rel="stylesheet" />
      </head>
      <body><ThemeProvider><I18nProvider><Boot />{children}</I18nProvider></ThemeProvider></body>
    </html>
  );
}
