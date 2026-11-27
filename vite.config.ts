import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Vercel / normal web: base "/". Tauri desktop pack: relative "./".
const isTauri = Boolean(
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.TAURI_ENV_PLATFORM,
);

export default defineConfig({
  plugins: [
    react(),
    // Offline iPad/home-screen app. Skip for Tauri — desktop already bundles assets.
    !isTauri &&
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        includeAssets: [
          'icon-192.png',
          'icon-512.png',
          'apple-touch-icon.png',
          'brand-watermark.png',
          'brand-watermark.webp',
          'manifest.webmanifest',
        ],
        manifest: {
          name: 'Neonmatik CAD',
          short_name: 'Neonmatik',
          description: 'Neon channel CAD — monoline SVG to neon geometry',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          background_color: '#1e1226',
          theme_color: '#1e1226',
          icons: [
            {
              src: '/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // Avoid workbox→terser early-exit failures on some Node/sandbox builds.
          mode: 'development',
          // ProductShell + manifold WASM can exceed the 2 MiB default.
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,webp,svg,wasm,ttf,woff2,webmanifest}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api/],
        },
        devOptions: {
          enabled: false,
        },
      }),
  ].filter(Boolean),
  clearScreen: false,
  base: isTauri ? './' : '/',
  envPrefix: ['VITE_', 'TAURI_'],
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
  },
  optimizeDeps: {
    exclude: ['manifold-3d'],
  },
  worker: {
    format: 'es',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
