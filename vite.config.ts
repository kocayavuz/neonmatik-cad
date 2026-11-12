import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Vercel / normal web: base "/". Tauri desktop pack: relative "./".
const isTauri = Boolean(
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.TAURI_ENV_PLATFORM,
);

export default defineConfig({
  plugins: [react()],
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
