import { createPublicClient, http, isAddress, getAddress, parseAbiItem, type Address } from 'viem';
import { mainnet } from '@elysium/config';
import { disabledStrategies } from '@elysium/executor';
import kinlend from '../../../deployments/kinlend-evidence.json';
import protocols from '../../../deployments/protocols.json';
import { collectVenue, discoveryPolicy, presentDiscovery, scheduledVenue, venues, type DiscoveryEnv } from './discovery';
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

export interface Env extends DiscoveryEnv {
  RPC_URL?: string;
  RPC_FALLBACK?: string;
  RPC_RESERVE?: string;
  BETA_ORIGIN?: string;
  LOCAL_ORIGINS?: string;
  RATE_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  DB?: Database;
  INDEX_FACTORY?: string;
  INDEX_START?: string;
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

async function chain(env: Env) {
  const urls = [...new Set([env.RPC_URL || mainnet.rpcUrl, env.RPC_FALLBACK, env.RPC_RESERVE]
    .filter((url): url is string => Boolean(url)))];
  for (const [provider,url] of urls.entries()) {
    const rpc = createPublicClient({ transport: http(url, { timeout: 6000, retryCount: 0 }) });
    try {
      if (await rpc.getChainId() !== mainnet.chainId) {
        console.warn(JSON.stringify({ event:'rpc_wrong_chain', provider }));
        continue;
      }
      const latest = await rpc.getBlock();
      if (!latest.number || Math.abs(Date.now() / 1000 - Number(latest.timestamp)) > 120) {
        console.warn(JSON.stringify({ event:'rpc_tip_unavailable', provider }));
        continue;
      }
      return { latest, rpc };
    } catch (error) {
      const status = error instanceof Error && 'status' in error && typeof error.status === 'number' ? error.status : undefined;
      console.warn(JSON.stringify({ event:'rpc_failure', provider, name:error instanceof Error ? error.name : 'unknown', status }));
    }
  }
  throw Error('Elysium RPC unavailable');
}

type Client = Awaited<ReturnType<typeof chain>>['rpc'];
const networkCache = new WeakMap<Env, { expires:number; value:{chainId:number;block:string;timestamp:number;status:string} }>();

export async function updateIndex(env: Env, rpc: Client, tip: bigint) {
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
    try {
      const cached=networkCache.get(env);
      if (cached && cached.expires>Date.now()) return json(cached.value,200,5);
      const { latest } = await chain(env);
      const value={ chainId: mainnet.chainId, block: String(latest.number), timestamp: Number(latest.timestamp), status: 'connected' };
      networkCache.set(env,{expires:Date.now()+5000,value});
      return json(value,200,5);
    } catch {
      return json({ chainId: mainnet.chainId, status: 'unavailable' }, 503);
    }
  }
  if (path === '/executor') {
    if (!env.DB) return json({ ...disabledStrategies(0), heartbeat: null });
    const heartbeat = await env.DB.prepare("SELECT checked_at,payload FROM heartbeat WHERE key = 'strategy'").first<{checked_at: string; payload: string}>();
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
    const allowed = origin !== null && (origin === env.BETA_ORIGIN || env.LOCAL_ORIGINS?.split(',').includes(origin));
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
    const now=event.scheduledTime ?? Date.now();
    const writeHeartbeat = async (details: { block: string | null; index: string; discovery: string }) => {
      const payload = { ...disabledStrategies(0), ...details };
      if (env.DB) await env.DB.prepare("INSERT INTO heartbeat VALUES ('strategy',?,?) ON CONFLICT(key) DO UPDATE SET checked_at=excluded.checked_at,payload=excluded.payload")
        .bind(new Date().toISOString(), JSON.stringify(payload)).run();
      console.log(JSON.stringify({ event: 'executor_heartbeat', ...payload }));
    };
    const tip = await chain(env).catch(() => null);
    if (!tip) {
      await writeHeartbeat({block:null,index:'unavailable',discovery:'RPC unavailable'});
      return;
    }
    const { latest, rpc } = tip;
    let discovery: string = 'disabled';
    if (env.DB) {
      const venue=scheduledVenue(now);
      try {
        if (latest.number===null || !latest.hash) throw Error('Unsealed RPC block');
        const rows=await collectVenue(venue,rpc,{number:latest.number,hash:latest.hash,timestamp:latest.timestamp},discoveryPolicy(env));
        if (!rows.length || (await rpc.getBlock({blockNumber:latest.number})).hash!==latest.hash) throw Error('Missing or changed evidence');
        const write = env.DB.prepare(`INSERT INTO discovery_observations VALUES (?,?,?,?,?,'elysium-rpc',?)
          ON CONFLICT(venue) DO UPDATE SET block=excluded.block,block_hash=excluded.block_hash,observed_at=excluded.observed_at,
            recorded_at=excluded.recorded_at,payload=excluded.payload
          WHERE excluded.block>=discovery_observations.block AND excluded.recorded_at>discovery_observations.recorded_at`)
          .bind(venue,Number(latest.number),latest.hash,Number(latest.timestamp),now,JSON.stringify(rows));
        const history = env.DB.prepare(`INSERT OR IGNORE INTO discovery_history (venue,block,block_hash,observed_at,payload)
          SELECT venue,block,block_hash,observed_at,payload FROM discovery_observations WHERE venue=? AND recorded_at=?`).bind(venue, now);
        const prune = env.DB.prepare('DELETE FROM discovery_history WHERE venue=? AND observed_at<?')
          .bind(venue, Math.floor(now / 1000) - historyRetentionSeconds);
        await env.DB.batch([write, history, prune]);
        discovery=venue+': observed';
      } catch {
        discovery=venue+': unavailable';
      }
    }
    const mode = await updateIndex(env, rpc, latest.number!);
    await writeHeartbeat({block:String(latest.number),index:mode,discovery});
  },
};
