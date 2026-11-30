import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';
import basicSsl from '@vitejs/plugin-basic-ssl';
import type { Plugin } from 'vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * Build stamp shown in Settings and the update toast. On GitHub Actions every deploy gets the next
 * run number (v1.0.<run>); local builds say "-dev". The same info goes to version.json, which the
 * app fetches (uncached) to say which version an update brings.
 */
function buildInfo() {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
  let sha = process.env.GITHUB_SHA?.slice(0, 7);
  if (!sha) {
    try { sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { sha = 'local'; }
  }
  const [major, minor] = pkg.version.split('.');
  const run = process.env.GITHUB_RUN_NUMBER;
  const version = run ? `${major}.${minor}.${run}` : `${pkg.version}-dev`;
  return { version, sha, built: new Date().toISOString() };
}
const BUILD = buildInfo();

function versionFile(): Plugin {
  return {
    name: 'map-hoppers-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(BUILD) });
    },
  };
}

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
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [
    securityMeta(),
    versionFile(),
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
        // always fetched live, so the update toast can name the new version
        globIgnores: ['version.json'],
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
