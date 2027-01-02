import { execFileSync } from 'node:child_process';

const APPS = [
  { id: 'weather', config: 'vite.config.ts' },
  { id: 'season', config: 'vite.season.config.ts' },
  { id: 'climate', config: 'vite.climate.config.ts' },
  { id: 'sky', config: 'vite.sky.config.ts' },
  { id: 'ocean', config: 'vite.ocean.config.ts' },
  { id: 'air', config: 'vite.air.config.ts' },
  { id: 'ground', config: 'vite.ground.config.ts' },
  { id: 'trip', config: 'vite.trip.config.ts' },
  { id: 'mountain', config: 'vite.mountain.config.ts' },
];

const viteBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';

console.log('Building Probably Hub root -> dist-hub/');
execFileSync(viteBin, ['vite', 'build', '--config', 'vite.hub.config.ts'], {
  stdio: 'inherit',
  env: process.env,
});

for (const app of APPS) {
  console.log(`Building /${app.id}/ -> dist-hub/${app.id}/`);
  execFileSync(viteBin, ['vite', 'build', '--config', app.config], {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_BASE_PATH: `/${app.id}/`,
      VITE_OUT_DIR: `dist-hub/${app.id}`,
    },
  });
}

console.log('Unified Probably Hub bundle built cleanly in dist-hub/');
