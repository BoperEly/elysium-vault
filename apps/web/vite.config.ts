import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

const envDir = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, envDir);
  const publicBeta = env.VITE_PUBLIC_BETA === '1';
  const testnetRelease = env.VITE_MODE === 'testnet';
  const rpcOrigin = 'https://rpc.elysium.kinetiq.xyz';
  const testnetOrigin = 'https://testnet-rpc.elysium.kinetiq.xyz';
  const api = env.VITE_DISCOVERY_API ? new URL(env.VITE_DISCOVERY_API) : null;
  if (publicBeta && (env.VITE_MODE || (env.VITE_ELYSIUM_RPC && env.VITE_ELYSIUM_RPC !== rpcOrigin) ||
    !api || api.protocol !== 'https:' || !api.hostname.endsWith('.workers.dev') || api.href !== api.origin + '/')) {
    throw Error('Public beta requires the official RPC, an HTTPS workers.dev API origin and the default release mode.');
  }
  if (testnetRelease && (api || env.VITE_ELYSIUM_RPC)) throw Error('Testnet builds use the official testnet RPC and have no mainnet discovery endpoint.');
  const connectSources = testnetRelease ? testnetOrigin : [rpcOrigin, api?.origin].filter(Boolean).join(' ');
  const headers = [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: no-referrer',
    '  X-Frame-Options: DENY',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
    `  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ${connectSources}; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`,
    '',
  ].join('\n');
  return {
  envDir,
  server: command === 'serve' && process.env.ELYSIUM_PREVIEW_PROXY === '1' ? {
    proxy: {
      '^/discovery(?:/history)?(?:\\?|$)': {
        target: 'https://elysium-vault-api.boperely-elysium.workers.dev', changeOrigin: true,
      },
    },
  } : undefined,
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
  }, {
    name: 'public-beta-headers',
    apply: 'build',
    generateBundle() {
      if (publicBeta || testnetRelease) this.emitFile({ type: 'asset', fileName: '_headers', source: headers });
    },
  }],
  build: {
    outDir: testnetRelease ? 'dist-testnet' : 'dist',
    license: { fileName: 'THIRD_PARTY_LICENSES.md' },
    rollupOptions: { output: { manualChunks(id) {
      if (id.includes('node_modules') && /recharts|d3-|victory-vendor/.test(id)) return 'charts';
      if (id.includes('node_modules') && /wagmi|viem|@tanstack|ox@/.test(id)) return 'ethereum';
    } } },
  },
  };
});
