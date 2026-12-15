import path from 'node:path';
import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const { API_PORT } = loadEnv('', path.resolve(import.meta.dirname, '..'), 'API_');
const api = `http://127.0.0.1:${API_PORT || 4000}`;
export default defineConfig({
  plugins: [react(), tailwind()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') }, dedupe: ['react', 'react-dom', 'three'] },
  server: {
    host: true, // reachable from phones on the same network
    port: 5173, strictPort: true,
    proxy: { '/api': api, '/uploads': api, '/socket.io': { target: api, ws: true } },
  },
  build: { chunkSizeWarningLimit: 1100 },
});
