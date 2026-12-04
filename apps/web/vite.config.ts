import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { formatTitle, publicPages, slugFor, website } from './src/siteMetadata';

const envDir = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig(async ({ command, mode }): Promise<UserConfig> => {
  const env = loadEnv(mode, envDir);
  const docs = (await readFile(new URL('./src/product-docs.md', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const articlePages = Object.fromEntries([...docs.matchAll(/^## (.+)$/gm)].map(([, title]) =>
    ['/docs/' + slugFor(title), [title, `Read ${title} in the Erolend documentation.`]]));
  const pages = { ...publicPages, ...articlePages };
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
  define: { __EROLEND_DOC_PAGES__: JSON.stringify(articlePages) },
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
      const serveManifest = (route: string, path: string) => server.middlewares.use(route, (request, response) => {
        if (request.method !== 'GET') { response.statusCode = 405; response.end(); return; }
        const loopback = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(request.headers.host ?? '');
        if (!loopback) { response.statusCode = 404; response.end(); return; }
        void readFile(new URL(path, import.meta.url), 'utf8').then(
          manifest => {
            response.setHeader('Content-Type', 'application/json; charset=utf-8');
            response.setHeader('Cache-Control', 'no-store');
            response.end(manifest);
          },
          () => { response.statusCode = 404; response.end(); },
        );
      });
      serveManifest('/local.json', '../../deployments/local.json');
      serveManifest('/idle-v2-unsigned.json', '../../.tools/erolend-idle-v2-release.json');
      serveManifest('/evle-unsigned.json', '../../.tools/evle-unsigned.json');
    },
  }, {
    name: 'public-beta-headers',
    apply: 'build',
    generateBundle() {
      if (publicBeta || testnetRelease) this.emitFile({ type: 'asset', fileName: '_headers', source: headers });
    },
    async writeBundle({ dir }) {
      if (!dir) return;
      // Pages serves these files at extensionless URLs and uses its SPA fallback for other paths.
      const index = await readFile(join(dir, 'index.html'), 'utf8');
      const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
      await Promise.all(Object.entries(pages).filter(([path]) => path !== '/').map(async ([path, [label, summary]]) => {
        const title = escape(formatTitle(label));
        const description = escape(summary);
        const url = website + path;
        const html = index.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
          .replace(/(rel="canonical" href="|property="og:url" content=")[^"]+/g, '$1' + url)
          .replace(/((?:name="description"|property="og:description"|name="twitter:description") content=")[^"]+/g, '$1' + description)
          .replace(/((?:property="og:title"|name="twitter:title") content=")[^"]+/g, '$1' + title);
        const file = join(dir, path.slice(1) + '.html');
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, html);
      }));
      const urls = Object.keys(pages).map(path => `  <url><loc>${website + path}</loc></url>`).join('\n');
      await writeFile(join(dir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
      for (const folder of ['assets', 'fonts']) {
        await mkdir(join(dir, folder), { recursive: true });
        await writeFile(join(dir, folder, '404.html'), '<!doctype html><title>Asset unavailable</title><h1>Asset unavailable</h1>');
      }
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
