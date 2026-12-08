import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:8000';
const apiProxy = { target: apiProxyTarget, changeOrigin: false };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    globalSetup: ['./src/test/globalSetup.js'],
    setupFiles: ['./src/test/setup.js'],
    restoreMocks: true,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': apiProxy,
      '/sanctum/csrf-cookie': apiProxy,
    },
  },
});
