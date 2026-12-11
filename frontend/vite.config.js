import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// TODO: Cấu hình proxy /api và /web về PHP cục bộ để tránh CORS & giữ cookie session
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost/final-api',
        changeOrigin: true,
      },
      '/web': {
        target: 'http://localhost/final-api',
        changeOrigin: true,
      },
    },
  },
});

