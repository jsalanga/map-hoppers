import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';
import basicSsl from '@vitejs/plugin-basic-ssl';
import type { Plugin } from 'vite';

/**
 * GitHub Pages can't send response headers, so the kid-safety lock-down (same-origin only,
 * no third parties, no referrer) goes into the built page as <meta> tags. Build-only, because
 * the dev server needs its HMR websocket. (`frame-ancestors` can't be set from a meta tag.)
 */
const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "worker-src 'self'",
  "connect-src 'self'",
  "font-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function securityMeta(): Plugin {
  return {
    name: 'mh-security-meta',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
      { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
    ],
  };
}

export default defineConfig(({ mode }) => ({
  // Relative base so the build works on any static host path.
  base: './',
  plugins: [
    securityMeta(),
    // `npm run dev:device` → HTTPS on the LAN so service workers + audio work on a real iPad/iPhone.
    ...(mode === 'device' ? [basicSsl()] : []),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg', 'favicon.svg'],
      manifest: {
        name: 'Map Hoppers',
        short_name: 'Map Hoppers',
        description: 'Hop, fly and blast your way across all 50 states!',
        theme_color: '#2bb3c0',
        background_color: '#bfeaf5',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,json,png,svg,woff2,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three/')) return 'three';
        },
      },
    },
  },
  server: { host: mode === 'device' ? true : undefined },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
}));
