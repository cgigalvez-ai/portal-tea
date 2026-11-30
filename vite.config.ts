import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/health': { target: 'http://127.0.0.1:3000', headers: { host: 'localhost:3000' } },
      '/api/persistence': { target: 'http://127.0.0.1:3000', headers: { host: 'localhost:3000' } },
    },
  },
});
