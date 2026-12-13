import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const localBrandAssets = new Map([
  ['/brand-assets/pacd-logo.png', fileURLToPath(new URL('./assets/brand/pacd-logo.png', import.meta.url))],
  ['/brand-assets/matalan-logo.png', fileURLToPath(new URL('./assets/brand/matalan-logo.png', import.meta.url))],
]);

function serveWindowsBrandAssets() {
  return {
    name: 'serve-windows-brand-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        const assetPath = localBrandAssets.get(pathname);
        if (!assetPath) return next();
        response.setHeader('Content-Type', 'image/png');
        response.end(readFileSync(assetPath));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serveWindowsBrandAssets()],
  base: '/',
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3100',
      '/carton-supply-report': {
        target: 'http://127.0.0.1:8502',
        changeOrigin: false,
        ws: true,
      },
    },
  },
});
