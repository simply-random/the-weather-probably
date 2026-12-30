import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: path.resolve(process.cwd(), 'hub'),
  publicDir: path.resolve(process.cwd(), 'hub/public'),
  plugins: [react()],
  build: {
    outDir: path.resolve(process.cwd(), 'dist-hub'),
    emptyOutDir: true,
  },
  server: {
    port: 5170,
    host: true,
  },
});
