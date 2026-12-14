import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@teams-ai-os/shared': fileURLToPath(
        new URL('../../packages/shared/src/index.ts', import.meta.url),
      ),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3978',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:3978',
        changeOrigin: true,
      },
      '/yjs': {
        target: 'ws://localhost:3978',
        ws: true,
      },
    },
  },
});
