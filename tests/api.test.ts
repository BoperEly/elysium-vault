import { expect, it, vi } from 'vitest';
import worker, { handle, updateIndex } from '../apps/api/src/index';

it('allows the configured Pages and custom-domain origins and protects every browser response', async () => {
  const origin = 'https://beta.pages.dev';
  const release = 'https://erolend.xyz';
  const env = { BETA_ORIGIN: origin, RELEASE_ORIGIN: release };
  const endpoint = 'https://api.workers.dev/health';
  const reply = await worker.fetch(new Request(endpoint, { headers: { Origin: origin } }), env);
  expect(reply.status).toBe(200);
  expect(reply.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  expect(reply.headers.get('Vary')).toBe('Origin');
  expect(reply.headers.get('X-Content-Type-Options')).toBe('nosniff');
  const releaseReply = await worker.fetch(new Request(endpoint, { headers: { Origin: release } }), env);
  expect(releaseReply.status).toBe(200);
  expect(releaseReply.headers.get('Access-Control-Allow-Origin')).toBe(release);
  for (const untrusted of ['null', origin + '.invalid', release + '.invalid', 'http://erolend.xyz', 'https://www.erolend.xyz', 'http://127.0.0.1:5175']) {
    const rejected = await worker.fetch(new Request(endpoint, { headers: { Origin: untrusted } }), env);
    expect(rejected.status).toBe(403);
    expect(rejected.headers.has('Access-Control-Allow-Origin')).toBe(false);
  }
  const post = await worker.fetch(new Request(endpoint, { method: 'POST', headers: { Origin: origin } }), env);
  expect(post.status).toBe(405);
  expect(post.headers.get('Allow')).toBe('GET');
  expect((await worker.fetch(new Request(endpoint), env)).status).toBe(200);
});

it('returns a retry window when the edge limiter closes a client bucket', async () => {
  const limit = vi.fn(async () => ({ success:false }));
  const request = new Request('https://api.workers.dev/health', { headers:{ 'CF-Connecting-IP':'192.0.2.1' } });
  const response = await worker.fetch(request, { RATE_LIMITER:{ limit } });
  expect(limit).toHaveBeenCalledWith({ key:'192.0.2.1' });
  expect(response.status).toBe(429);
  expect(response.headers.get('Retry-After')).toBe('60');
});

const request = (path: string, method = 'GET') => new Request('https://worker.invalid' + path, { method });
it('provides health and verified protocol statuses in read-only mode', async () => {
  expect(await (await handle(request('/health'), {})).json()).toEqual({ status: 'ok', indexConfigured: false, mode: 'read-only' });
  const { protocols } = await (await handle(request('/protocols'), {})).json();
  expect(protocols.length).toBeGreaterThan(4);
  expect(protocols.every((protocol: { activation: string }) => protocol.activation === 'disabled')).toBe(true);
  expect((await handle(request('/protocols', 'POST'), {})).status).toBe(405);
});

it('validates API inputs and reports unavailable indexing and RPC', async () => {
  expect((await handle(request('/vaults/bad-address'), {})).status).toBe(400);
  expect((await handle(request('/vaults/0x0000000000000000000000000000000000000001'), {})).status).toBe(503);
  expect((await handle(request('/network'), { RPC_URL: 'http://127.0.0.1:1' })).status).toBe(503);
});

it('rejects a stale primary and accepts a fresh fallback only on Elysium', async () => {
  function makeRpc(primaryAge: number, fallbackChain: string) {
    return vi.fn(async (url: string, options?: RequestInit) => {
      const {id,method} = JSON.parse(String(options?.body));
      const primary=url.includes('primary');
      const timestamp=BigInt(Math.floor(Date.now()/1000)-(primary?primaryAge:2));
      const result=method==='eth_chainId' ? (primary?'0x1863d':fallbackChain) :
        {number:'0x100',timestamp:'0x'+timestamp.toString(16),transactions:[]};
      return Response.json({jsonrpc:'2.0',id,result});
    });
  }
  const env={RPC_URL:'https://primary.invalid',RPC_FALLBACK:'https://fallback.invalid'};
  vi.stubGlobal('fetch',makeRpc(3600,'0x1863d'));
  try {
    expect((await handle(request('/network'),env)).status).toBe(200);
    vi.stubGlobal('fetch',makeRpc(3600,'0x1'));
    expect((await handle(request('/network'),{...env})).status).toBe(503);
  } finally { vi.unstubAllGlobals(); }
});

it('restarts an index from its origin on a finalized checkpoint mismatch', async () => {
  const recorded: unknown[][] = [];
  const db = {
    prepare(query: string) {
      return {
        bind(...args: unknown[]) { recorded.push([query, ...args]); return this; },
        first: async <T>() => ({ block: 12, hash: 'old' }) as T,
        all: async <T>() => ({ results: [] as T[] }),
        run: async () => undefined,
      };
    },
    batch: vi.fn(async () => []),
  };
  const getBlock = vi.fn(async ({ blockNumber }: { blockNumber?: bigint }) => ({
    number: blockNumber ?? 20n, hash: 'canonical',
  }));
  const rpc = { getCode: async () => '0x1234', getBlock, getLogs: async () => [] } as unknown as Parameters<typeof updateIndex>[1];
  const result = await updateIndex({ DB: db, INDEX_FACTORY: '0x0000000000000000000000000000000000000001', INDEX_START: '10' }, rpc, 20n);
  expect(result).toBe('indexed-through-20');
  const deletion = recorded.find(([sql]) => String(sql).startsWith('DELETE'));
  expect(deletion?.[3]).toBe(10);
  expect(deletion?.at(-1)).toBe('old');
  expect(db.batch).toHaveBeenCalledTimes(1);
});
