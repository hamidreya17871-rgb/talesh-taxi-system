import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// Keep the web client usable on the last browser generations that can run on
// Windows 7 (for example Chrome 109 / Firefox 115 ESR), while retaining support
// for current Windows, macOS, Linux, Android and iOS browsers.
const compatibilityTargets = [
  'chrome109',
  'firefox115',
  'edge109',
  'safari15.6',
];

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    target: compatibilityTargets,
    cssTarget: compatibilityTargets,
  },
});
