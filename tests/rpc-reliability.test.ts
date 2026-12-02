import { afterEach,expect,it,vi } from 'vitest';
import worker,{ handle,type Env } from '../apps/api/src/index';
import { retryDeadline,rpcPool } from '../apps/api/src/rpc';

afterEach(()=>vi.unstubAllGlobals());

const primary='https://rate-limited.invalid';
const fallback='https://working.invalid';
const timestamp=()=>Math.floor(Date.now()/1000)-1;
const respond=(request:{id:number;method:string})=>({
  jsonrpc:'2.0',id:request.id,result:request.method==='eth_chainId'?'0x1863d':
    {number:'0x100',timestamp:'0x'+timestamp().toString(16),transactions:[]},
});

it('respects Retry-After and restores cooldown when a new invocation starts',async()=>{
  const fetcher=vi.fn(async (url:string,options:RequestInit)=>{
    if (new URL(url).origin===primary) return new Response(null,{status:429,headers:{'Retry-After':'180'}});
    return Response.json((JSON.parse(String(options.body)) as Parameters<typeof respond>[0][]).map(respond));
  });
  vi.stubGlobal('fetch',fetcher);
  const env={RPC_URL:primary,RPC_FALLBACK:fallback};
  const pool=rpcPool(env);
  expect(await pool.read(async (_rpc,latest)=>latest.number)).toBe(256n);
  expect(pool.health[0]).toMatchObject({lastResult:'rate-limited',failures:1});
  expect(pool.health[0].retryAt-Date.now()).toBeGreaterThan(170_000);
  expect(pool.requests()).toBe(2);
  fetcher.mockClear();
  await rpcPool(env,pool.health).read(async()=>undefined);
  expect(fetcher.mock.calls.map(([url])=>new URL(url).origin)).toEqual([fallback]);
  expect(retryDeadline(new Date(120_000).toUTCString(),0)).toBe(120_000);
});

it('falls back to individual requests for a provider that rejects batch requests',async()=>{
  vi.stubGlobal('fetch',vi.fn(async (_url:string,options:RequestInit)=>{
    const payload=JSON.parse(String(options.body));
    return Array.isArray(payload)?new Response(null,{status:400}):Response.json(respond(payload));
  }));
  const pool=rpcPool({RPC_URL:primary});
  expect(await pool.read(async (_rpc,latest)=>latest.number)).toBe(256n);
  expect(pool.requests()).toBe(3);
  expect(pool.health[0].unbatched).toBe(true);
});

it('serves the stored network sample and keeps it during scheduled RPC outages',async()=>{
  const fetcher=vi.fn();
  vi.stubGlobal('fetch',fetcher);
  const now=Date.now();
  const network={chainId:99901,block:'42',timestamp:timestamp()-200};
  const recorded: unknown[][]=[];
  const env:Env={RPC_URL:primary,DB:{
    prepare(query) {
      return {
        bind(...args) { recorded.push([query,...args]); return this; },
        first:async<T>()=>({checked_at:new Date(now-60000).toISOString(),payload:JSON.stringify({network,
          providers:{0:{failures:1,retryAt:now+60000,lastResult:'rate-limited'}}})}) as T,
        all:async<T>()=>({results:[] as T[]}),run:async()=>undefined,
      };
    },batch:vi.fn(async()=>[]),
  }};
  const response=await handle(new Request('https://api.invalid/network'),env);
  expect(await response.json()).toMatchObject({...network,status:'stale'});
  await worker.scheduled({scheduledTime:now},env);
  expect(fetcher).not.toHaveBeenCalled();
  expect(env.DB?.batch).not.toHaveBeenCalled();
  expect(JSON.parse(String(recorded[0][2]))).toMatchObject({network,discoveryFailures:1,requests:0,nextDiscoveryAt:now+240000});
});
