/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig({
  plugins: [preact()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  // Relative paths so the same build loads inside Tauri and Capacitor.
  base: './',
  server: {
    // Reachable from the Windows browser and from a phone on the same Wi-Fi.
    host: true,
    port: 5173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
    // Fixed time zone (UTC+05:30) so local-month tests give the same result everywhere.
    env: { TZ: 'Asia/Kolkata' },
  },
});
