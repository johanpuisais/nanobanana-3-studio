import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        timeout: 660000,
        proxyTimeout: 660000,
      },
      '/outputs': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
