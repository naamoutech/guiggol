// Interface GUIGGOL (Next.js). L'API est servie sous la même origine via /api (cookie __Host- et CSRF).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const API_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  reactStrictMode: true,
  turbopack: { root },
  outputFileTracingRoot: root,
  async rewrites() { return [{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }]; },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
      // D-086 : politique de contenu ; D-089 : fenêtre de paiement par carte (Paddle) seulement (tout vient de l'appli ; photos/vocaux éventuellement depuis un stockage HTTPS) et HTTPS imposé.
      { key: 'Content-Security-Policy', value: [
        "default-src 'self'", "script-src 'self' 'unsafe-inline' https://cdn.paddle.com", "style-src 'self' 'unsafe-inline' https://cdn.paddle.com", "font-src 'self' data:",
        "img-src 'self' data: blob: https:", "media-src 'self' blob: https:", "connect-src 'self' https:", "worker-src 'self'", "manifest-src 'self'",
        "frame-src https://buy.paddle.com https://sandbox-buy.paddle.com", "object-src 'none'", "base-uri 'self'", "form-action 'self' https://accounts.google.com", "frame-ancestors 'none'",
      ].join('; ') },
      { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
    ] }];
  },
};
