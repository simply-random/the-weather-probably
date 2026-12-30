import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: path.resolve(process.cwd(), 'ocean'),
  publicDir: path.resolve(process.cwd(), 'ocean/public'),
  plugins: [react()],
  build: {
    outDir: path.resolve(process.cwd(), 'dist-ocean'),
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
    port: 5177,
    host: true,
  },
});
