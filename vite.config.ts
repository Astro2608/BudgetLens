import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react(), {
    name: 'budgetlens-offline-assets',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      // Include emitted fonts, PDF workers and split chunks, even before first use.
      const assets = Object.keys(bundle).filter(name => name.startsWith('assets/')).sort();
      const hash = createHash('sha256');
      for (const name of Object.keys(bundle).sort()) {
        const item = bundle[name];
        hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
      }
      const id = hash.digest('hex').slice(0, 20);
      this.emitFile({
        type: 'asset', fileName: 'sw-assets.js',
        source: 'self.releaseId=' + JSON.stringify(id) + ';self.releaseAssets=' +
          JSON.stringify(assets.map(name => '/' + name)) + ';',
      });
    },
  }],
  base: '/',
  server: {
    port: 5173
  },
  build: {
    outDir: 'dist',
    sourcemap: false
  }
});
