import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const LOCAL_DATA_DIR =
  process.env.SEASON_DATA_DIR || process.env.WEATHER_DATA_DIR || path.resolve(process.cwd(), 'data');

/**
 * Serves static long-range files (`longrange/<model>/latest.json`, `manifest.json`, `<var>/<period>.i16.gz`,
 * `signals/*`) from `SEASON_DATA_DIR` / `WEATHER_DATA_DIR` (or `./data`) under `/data/*` during local dev.
 */
function localSeasonDataPlugin(): Plugin {
  return {
    name: 'local-season-data',
    configureServer(server) {
      server.middlewares.use('/data', (req, res, next) => {
        const rawUrl = (req.url || '/').split('?')[0];
        const rel = decodeURIComponent(rawUrl).replace(/^\/+/, '');
        const full = path.resolve(LOCAL_DATA_DIR, rel);
        const root = path.resolve(LOCAL_DATA_DIR);
        if (!full.startsWith(root) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        res.setHeader('Access-Control-Allow-Origin', '*');
        if (full.endsWith('.json')) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
        } else if (full.endsWith('.gz')) {
          res.setHeader('Content-Type', 'application/octet-stream');
          res.setHeader('Content-Encoding', 'gzip');
        } else {
          res.setHeader('Content-Type', 'application/octet-stream');
        }
        fs.createReadStream(full).pipe(res);
      });
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  root: path.resolve(process.cwd(), 'season'),
  publicDir: path.resolve(process.cwd(), 'season/public'),
  plugins: [react(), localSeasonDataPlugin()],
  build: {
    outDir: process.env.VITE_OUT_DIR ? path.resolve(process.cwd(), process.env.VITE_OUT_DIR) : path.resolve(process.cwd(), 'dist-season'),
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
    port: 5174,
    host: true,
  },
});
