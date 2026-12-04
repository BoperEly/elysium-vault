import { isAddress, getAddress, parseAbiItem, type Address } from 'viem';
import { mainnet } from '@elysium/config';
import { disabledStrategies } from '@elysium/executor';
import kinlend from '../../../deployments/kinlend-evidence.json';
import protocols from '../../../deployments/protocols.json';
import { collectVenue, discoveryPolicy, presentDiscovery, venues, type DiscoveryEnv } from './discovery';
import { networkStatus, rpcPool, type NetworkSample, type ProviderHealth, type RpcClient, type RpcEnv } from './rpc';
import { sampleEvleRisk, unavailableEvleRisk } from './evle';
import type { Opportunity } from '../../../packages/shared/src/discovery';

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface Database {
  prepare(query: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
}

export interface Env extends DiscoveryEnv, RpcEnv {
  BETA_ORIGIN?: string;
  RELEASE_ORIGIN?: string;
  LOCAL_ORIGINS?: string;
  RATE_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  DB?: Database;
  INDEX_FACTORY?: string;
  INDEX_START?: string;
  DISCOVERY_INTERVAL_MINUTES?: string;
  EVLE_MONITOR?: string;
  EVLE_APPROVED_RISK_HASH?: string;
}

const event = parseAbiItem('event VaultCreated(address indexed owner,address indexed asset,address vault)');
const activity = [
  parseAbiItem('event Deposited(uint256 assets)'),
  parseAbiItem('event Withdrawn(uint256 assets,bool unwrapped)'),
];
const limiter = new Map<string, { expires: number; remaining: number }>();
const maximumRate = 60;
const historyRetentionSeconds = 7 * 24 * 60 * 60;
const json = (data: unknown, status = 200, ttl = 0) => Response.json(data, {
  status, headers: { 'Cache-Control': ttl ? 'public, max-age=' + ttl : 'no-store' },
});

function rateAllowed(client: string, now = Date.now()) {
  if (limiter.size > 4096) {
    for (const [key, entry] of limiter) if (entry.expires <= now) limiter.delete(key);
    if (limiter.size > 4096 && !limiter.has(client)) return false;
  }
  let entry = limiter.get(client);
  if (!entry || entry.expires <= now) {
    entry = { expires: now + 60000, remaining: maximumRate };
    limiter.set(client, entry);
  }
  return entry.remaining-- > 0;
}

function indexConfig(env: Env) {
  if (!env.DB || !env.INDEX_FACTORY || !isAddress(env.INDEX_FACTORY) || !/^\d+$/.test(env.INDEX_START ?? '')) return null;
  const start = Number(env.INDEX_START);
  if (!Number.isSafeInteger(start) || start <= 0) return null;
  const factory = getAddress(env.INDEX_FACTORY.toLowerCase());
  return { db: env.DB, factory, start, key: mainnet.chainId + ':' + factory.toLowerCase() };
}

interface HeartbeatData {
  network?: NetworkSample;
  providers?: Record<number,ProviderHealth>;
  nextVenue?: number;
  nextDiscoveryAt?: number;
  discoveryFailures?: number;
  evle?: {checkedAt:number; block:string|null; checks:Awaited<ReturnType<typeof sampleEvleRisk>>};
}
type HeartbeatRow = {checked_at:string;payload:string};
const networkCache = new WeakMap<Env, { expires:number; value:NetworkSample }>();
const heartbeatQuery = "SELECT checked_at,payload FROM heartbeat WHERE key = 'strategy'";

export async function updateIndex(env: Env, rpc: RpcClient, tip: bigint) {
  const config = indexConfig(env);
  if (!config) return 'disabled';
  const { db, factory, start, key } = config;
  const scope = [mainnet.chainId, factory.toLowerCase()];
  if (!await rpc.getCode({ address: factory })) throw Error('Index factory has no runtime bytecode');
  const finalized = await rpc.getBlock({ blockTag: 'finalized' });
  if (!finalized.number || finalized.number > tip) throw Error('Finalized height unavailable');
  const end = Number(finalized.number);
  const prior = await db.prepare('SELECT block,hash FROM checkpoint WHERE key = ?').bind(key).first<{block: number; hash: string}>();
  let from = prior ? prior.block + 1 : start;
  if (prior) {
    if (prior.block > end) return 'waiting-for-finality';
    const canonical = await rpc.getBlock({ blockNumber: BigInt(prior.block) });
    if (canonical.hash !== prior.hash) from = start;
  }
  if (from > end) return 'up-to-date';
  const to = Math.min(from + 999, end);
  const range = { fromBlock: BigInt(from), toBlock: BigInt(to) };
  const last = await rpc.getBlock({ blockNumber: range.toBlock });
  const creations = await rpc.getLogs({ ...range, address: factory, event, strict: true });
  const known = await db.prepare("SELECT vault FROM indexed_events WHERE chain = ? AND factory = ? AND event = 'VaultCreated' AND block < ? ORDER BY block LIMIT 2001")
    .bind(...scope, from).all<{ vault: Address }>();
  if (known.results.length > 2000) throw Error('Free-tier vault indexing capacity reached');
  const addresses = [...new Set([...known.results.map(row => row.vault), ...creations.map(log => log.args.vault)])];
  // Configured cron workload is intentionally limited until throughput is measured.
  if (addresses.length > 200) throw Error('Index address batch limit reached');
  const logs = addresses.length ? await rpc.getLogs({ ...range, address: addresses, events: activity, strict: true }) : [];
  if ((await rpc.getBlock({ blockNumber: range.toBlock })).hash !== last.hash) throw Error('Chain changed while reading logs');

  if (creations.length + logs.length > 500) throw Error('Index event batch limit reached');
  // Every mutation compares against the same old checkpoint. D1 batches are atomic.
  const guard = prior ? 'EXISTS (SELECT 1 FROM checkpoint WHERE key=? AND block=? AND hash=?)' :
    'NOT EXISTS (SELECT 1 FROM checkpoint WHERE key=?)';
  const expected = prior ? [key, prior.block, prior.hash] : [key];
  const insert = 'INSERT OR IGNORE INTO indexed_events(chain,factory,block,tx,log_index,event,owner,asset,vault,amount)' +
    ' SELECT ?,?,?,?,?,?,?,?,?,? WHERE ' + guard;
  const batch: Statement[] = [
    db.prepare('DELETE FROM indexed_events WHERE chain = ? AND factory = ? AND block >= ? AND ' + guard).bind(...scope, from, ...expected),
    ...creations.map(log => db.prepare(insert).bind(...scope, Number(log.blockNumber), log.transactionHash,
      log.logIndex, log.eventName, log.args.owner.toLowerCase(), log.args.asset, log.args.vault, null, ...expected)),
    ...logs.map(log => db.prepare(insert).bind(...scope, Number(log.blockNumber), log.transactionHash,
      log.logIndex, log.eventName, null, null, log.address, log.args.assets.toString(), ...expected)),
    db.prepare('INSERT INTO checkpoint SELECT ?,?,? WHERE ' + guard + ' ON CONFLICT(key) DO UPDATE SET block=excluded.block,hash=excluded.hash')
      .bind(key, to, last.hash, ...expected),
  ];
  await db.batch(batch);
  return 'indexed-through-' + to;
}

export async function handle(request: Request, env: Env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const client = request.headers.get('CF-Connecting-IP') ?? 'direct';
  const withinLimit = env.RATE_LIMITER ? (await env.RATE_LIMITER.limit({ key:client })).success : rateAllowed(client);
  if (!withinLimit) return json({ error: 'Rate limit exceeded' }, 429);
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === '/health') return json({ status: 'ok', indexConfigured: Boolean(indexConfig(env)), mode: 'read-only' });
  if (path === '/markets/evle/risk') {
    const heartbeat = await env.DB?.prepare(heartbeatQuery).first<HeartbeatRow>();
    const evle = heartbeat ? (JSON.parse(heartbeat.payload) as HeartbeatData).evle : undefined;
    const age = evle ? Date.now()-evle.checkedAt : Infinity;
    return age>=0&&age<=180_000 ? json(evle,200,15) : json({checks:unavailableEvleRisk()},503);
  }
  if (path === '/markets/kinlend') return json(kinlend, 200, 300);
  if (path === '/protocols') return json({ protocols }, 200, 300);
  if (path === '/discovery') {
    const snapshots=env.DB ? await env.DB.prepare('SELECT payload FROM discovery_observations ORDER BY venue').all<{payload:string}>() : {results:[]};
    const rows=snapshots.results.flatMap(row=>JSON.parse(row.payload) as Opportunity[]);
    return json({...presentDiscovery(rows,discoveryPolicy(env),Math.floor(Date.now()/1000)), monitoringConfigured:Boolean(env.DB)},200,30);
  }
  if (path === '/discovery/history') {
    const venue = venues.find(candidate => candidate === url.searchParams.get('venue'));
    if (!venue) return json({ error: 'Unknown discovery venue' }, 400);
    const cutoff = Math.floor(Date.now() / 1000) - historyRetentionSeconds;
    const snapshots = env.DB ? await env.DB.prepare(`SELECT block,block_hash,observed_at,payload FROM discovery_history
      WHERE venue=? AND observed_at>=? ORDER BY observed_at DESC,block DESC LIMIT 12`).bind(venue, cutoff)
      .all<{block:number;block_hash:string;observed_at:number;payload:string}>() : {results:[]};
    const samples = snapshots.results.map(row => ({ block:String(row.block), blockHash:row.block_hash,
      observedAt:row.observed_at, observations:JSON.parse(row.payload) as Opportunity[] }));
    return json({ venue, samples, monitoringConfigured:Boolean(env.DB) }, 200, 60);
  }
  if (path === '/network') {
    const cached = networkCache.get(env);
    if (cached && cached.expires > Date.now()) return json(networkStatus(cached.value),200,5);
    try {
      let value: NetworkSample | undefined;
      if (env.DB) {
        const heartbeat = await env.DB.prepare(heartbeatQuery).first<HeartbeatRow>();
        const state: HeartbeatData = heartbeat ? JSON.parse(heartbeat.payload) : {};
        value = state.network;
        if (!value && heartbeat && !state.providers) {
          // Keep the previous deployment's network endpoint available until the first new heartbeat.
          const pool = rpcPool(env);
          await pool.read(async () => undefined);
          value = pool.network();
        }
      } else {
        const pool = rpcPool(env);
        await pool.read(async () => undefined);
        value = pool.network();
      }
      if (!value) throw Error('No verified network sample');
      networkCache.set(env,{expires:Date.now()+5000,value});
      return json(networkStatus(value),200,5);
    } catch {
      return cached ? json({...networkStatus(cached.value),status:'stale'},200,5) :
        json({ chainId: mainnet.chainId, status: 'unavailable' }, 503);
    }
  }
  if (path === '/executor') {
    if (!env.DB) return json({ ...disabledStrategies(0), heartbeat: null });
    const heartbeat = await env.DB.prepare(heartbeatQuery).first<HeartbeatRow>();
    return json({ ...disabledStrategies(0), heartbeat: heartbeat ? { at: heartbeat.checked_at, data: JSON.parse(heartbeat.payload) } : null });
  }
  const match = /^\/(vaults|analytics)\/([^/]+)$/.exec(path);
  if (!match) return json({ error: 'Route not found' }, 404);
  if (!isAddress(match[2])) return json({ error: 'Invalid address' }, 400);
  const config = indexConfig(env);
  if (!config) return json({ status: 'index-unavailable', source: 'blockchain' }, 503);
  const address = match[2].toLowerCase();
  const scope = [mainnet.chainId, config.factory.toLowerCase(), address];
  const query = match[1] === 'vaults'
    ? "SELECT vault,asset,block,tx FROM indexed_events WHERE chain=? AND factory=? AND owner=? AND event='VaultCreated' ORDER BY block DESC LIMIT 100"
    : "SELECT event,amount,block,tx FROM indexed_events WHERE chain=? AND factory=? AND lower(vault)=? AND event IN ('Deposited','Withdrawn') ORDER BY block DESC,log_index DESC LIMIT 100";
  const result = await config.db.prepare(query).bind(...scope).all();
  return json({ source: 'finalized-events', records: result.results, complete: result.results.length < 100 }, 200, 30);
}

export default {
  async fetch(request: Request, env: Env) {
    const origin = request.headers.get('Origin');
    const allowed = origin !== null && (origin === env.BETA_ORIGIN || origin === env.RELEASE_ORIGIN ||
      env.LOCAL_ORIGINS?.split(',').includes(origin));
    let response: Response;
    if (origin !== null && !allowed) {
      response = json({ error: 'Origin not allowed' }, 403);
    } else {
      try { response = await handle(request, env); }
      catch (error) {
        console.error(JSON.stringify({ event: 'api_error', message: error instanceof Error ? error.name : 'unknown' }));
        response = json({ error: 'Read service unavailable' }, 503);
      }
    }
    response.headers.set('Vary', 'Origin');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    if (allowed) response.headers.set('Access-Control-Allow-Origin', origin);
    if (response.status === 405) response.headers.set('Allow', 'GET');
    if (response.status === 429) response.headers.set('Retry-After', '60');
    return response;
  },
  async scheduled(event: {scheduledTime?:number}, env: Env) {
    const now = event.scheduledTime ?? Date.now();
    const checkedAt = new Date(now).toISOString();
    const heartbeat = await env.DB?.prepare(heartbeatQuery).first<HeartbeatRow>();
    if (heartbeat && heartbeat.checked_at >= checkedAt) return;
    const prior: HeartbeatData = heartbeat ? JSON.parse(heartbeat.payload) : {};
    const interval = env.DISCOVERY_INTERVAL_MINUTES === '1' ? 60_000 : 120_000;
    const nextVenue = prior.nextVenue ?? 0;
    const venue = venues[nextVenue % venues.length];
    const shouldSample = Boolean(env.DB) && now >= (prior.nextDiscoveryAt ?? 0);
    const pool = rpcPool(env,prior.providers);
    let discovery = shouldSample ? venue+': unavailable' : 'waiting for next discovery slot';
    let index = 'unavailable';
    let discoveryFailures = prior.discoveryFailures ?? 0;
    let nextDiscoveryAt = prior.nextDiscoveryAt ?? 0;
    const monitor = env.EVLE_MONITOR==='1' && now-(prior.evle?.checkedAt??0)>=120_000;
    const unavailable = {checkedAt:now,block:null,checks:unavailableEvleRisk()};
    let evle:HeartbeatData['evle'] = monitor ? unavailable : prior.evle;
    try {
      const sample = await pool.read(async (rpc,latest) => {
        if (monitor && latest.number && latest.hash) {
          const block = latest.number;
          try {
            const checks = await sampleEvleRisk(rpc,block,latest.timestamp,env.EVLE_APPROVED_RISK_HASH);
            evle = (await rpc.getBlock({blockNumber:block})).hash===latest.hash ? {checkedAt:now,block:String(block),checks} : unavailable;
          } catch { evle = unavailable; }
        }
        if (!shouldSample) {
          index = await updateIndex(env,rpc,latest.number!);
          return null;
        }
        if (latest.number===null || !latest.hash) throw Error('Unsealed RPC block');
        const rows=await collectVenue(venue,rpc,{number:latest.number,hash:latest.hash,timestamp:latest.timestamp},discoveryPolicy(env));
        if (!rows.length || (await rpc.getBlock({blockNumber:latest.number})).hash!==latest.hash) throw Error('Missing or changed evidence');
        index = await updateIndex(env,rpc,latest.number);
        return {head:latest,rows};
      });
      if (sample && env.DB) {
        const { head,rows } = sample;
        const write = env.DB.prepare(`INSERT INTO discovery_observations VALUES (?,?,?,?,?,'elysium-rpc',?)
          ON CONFLICT(venue) DO UPDATE SET block=excluded.block,block_hash=excluded.block_hash,observed_at=excluded.observed_at,
            recorded_at=excluded.recorded_at,payload=excluded.payload
          WHERE excluded.block>=discovery_observations.block AND excluded.recorded_at>discovery_observations.recorded_at`)
          .bind(venue,Number(head.number),head.hash,Number(head.timestamp),now,JSON.stringify(rows));
        const history = env.DB.prepare(`INSERT OR IGNORE INTO discovery_history (venue,block,block_hash,observed_at,payload)
          SELECT venue,block,block_hash,observed_at,payload FROM discovery_observations WHERE venue=? AND recorded_at=?`).bind(venue, now);
        const prune = env.DB.prepare('DELETE FROM discovery_history WHERE venue=? AND observed_at<?')
          .bind(venue, Math.floor(now / 1000) - historyRetentionSeconds);
        await env.DB.batch([write, history, prune]);
        discovery=venue+': observed';
        discoveryFailures=0;
        nextDiscoveryAt=now+interval;
      }
    } catch {
      if (shouldSample) {
        discoveryFailures=Math.min(discoveryFailures+1,3);
        nextDiscoveryAt=now+Math.min(8*60_000,interval*2**discoveryFailures);
      }
    }
    const current=pool.network();
    const network=current && (!prior.network || BigInt(current.block)>=BigInt(prior.network.block))?current:prior.network;
    const payload={...disabledStrategies(0),block:network?.block??null,index,discovery,network,
      providers:pool.health,requests:pool.requests(),nextVenue:shouldSample?(nextVenue+1)%venues.length:nextVenue,
      nextDiscoveryAt,discoveryFailures,evle};
    if (env.DB) await env.DB.prepare(`INSERT INTO heartbeat VALUES ('strategy',?,?) ON CONFLICT(key)
      DO UPDATE SET checked_at=excluded.checked_at,payload=excluded.payload WHERE excluded.checked_at>heartbeat.checked_at`)
      .bind(checkedAt,JSON.stringify(payload)).run();
    console.log(JSON.stringify({ event:'executor_heartbeat', ...payload }));
  },
};
