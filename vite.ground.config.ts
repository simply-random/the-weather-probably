import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  root: path.resolve(process.cwd(), 'ground'),
  publicDir: path.resolve(process.cwd(), 'ground/public'),
  plugins: [react()],
  build: {
    outDir: process.env.VITE_OUT_DIR ? path.resolve(process.cwd(), process.env.VITE_OUT_DIR) : path.resolve(process.cwd(), 'dist-ground'),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/maplibre-gl')) return 'maplibre';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react-vendor';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5179,
    host: true,
  },
});
