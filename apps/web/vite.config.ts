import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

export default defineConfig({
  envDir: fileURLToPath(new URL('../../', import.meta.url)),
  plugins: [react(), tailwind(), {
    name: 'loopback-deployment',
    configureServer(server) {
      server.middlewares.use('/local.json', (request, response) => {
        if (request.method !== 'GET') { response.statusCode = 405; response.end(); return; }
        const loopback = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(request.headers.host ?? '');
        if (!loopback) { response.statusCode = 404; response.end(); return; }
        void readFile(new URL('../../deployments/local.json', import.meta.url), 'utf8').then(
          manifest => {
            response.setHeader('Content-Type', 'application/json; charset=utf-8');
            response.setHeader('Cache-Control', 'no-store');
            response.end(manifest);
          },
          () => { response.statusCode = 404; response.end(); },
        );
      });
    },
  }],
  build: {
    rollupOptions: { output: { manualChunks(id) {
      if (id.includes('node_modules') && /recharts|d3-|victory-vendor/.test(id)) return 'charts';
      if (id.includes('node_modules') && /wagmi|viem|@tanstack|ox@/.test(id)) return 'ethereum';
    } } },
  },
});
