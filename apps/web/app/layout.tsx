import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { I18nProvider } from '../lib/i18n';
import './globals.css';

export const metadata: Metadata = { title: 'GUIGGOL', description: "L'amour se construit à deux." };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#4A1232' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,500;0,600;1,500&display=swap" rel="stylesheet" />
      </head>
      <body><I18nProvider>{children}</I18nProvider></body>
    </html>
  );
}
