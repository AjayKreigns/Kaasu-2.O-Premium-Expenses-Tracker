import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {defineConfig, type Plugin} from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Lets the service worker precache every file of the build so the app opens offline right after
 * the first visit: emits precache.json (all output files) and stamps sw.js with a build id so the
 * browser sees a new worker, and a fresh cache, on every release.
 */
function precache(): Plugin {
  const buildId = Date.now().toString(36);
  let outDir = 'dist';
  return {
    name: 'kaasu-precache',
    apply: 'build',
    configResolved(cfg) {
      outDir = cfg.build.outDir;
    },
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter(f => !f.endsWith('.map'));
      this.emitFile({type: 'asset', fileName: 'precache.json', source: JSON.stringify({build: buildId, files})});
    },
    writeBundle() {
      const sw = join(outDir, 'sw.js');
      writeFileSync(sw, readFileSync(sw, 'utf8').replaceAll('__BUILD_ID__', buildId));
    },
  };
}

// base './' so the built app also loads from file:// (Electron) and Capacitor.
export default defineConfig({
  base: './',
  plugins: [react(), precache()],
  publicDir: 'public',
  build: {outDir: 'dist', chunkSizeWarningLimit: 2500},
});
