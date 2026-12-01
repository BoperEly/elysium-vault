import { createPublicClient, http, isAddress, getAddress, parseAbiItem, type Address } from 'viem';
import { mainnet } from '@elysium/config';
import { disabledStrategies } from '@elysium/executor';
import kinlend from '../../../deployments/kinlend-evidence.json';
import protocols from '../../../deployments/protocols.json';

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

export interface Env {
  RPC_URL?: string;
  RPC_FALLBACK?: string;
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
const json = (data: unknown, status = 200, ttl = 0) => Response.json(data, {
  status, headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': ttl ? 'public, max-age=' + ttl : 'no-store' },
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
  const urls = [...new Set([env.RPC_URL || mainnet.rpcUrl, env.RPC_FALLBACK].filter((url): url is string => Boolean(url)))];
  for (const url of urls) {
    const rpc = createPublicClient({ transport: http(url, { timeout: 6000, retryCount: 0 }) });
    try {
      if (await rpc.getChainId() !== mainnet.chainId) continue;
      const latest = await rpc.getBlock();
      if (!latest.number || Math.abs(Date.now() / 1000 - Number(latest.timestamp)) > 120) continue;
      return { latest, rpc };
    } catch {
      // Try the configured, chain-checked fallback.
    }
  }
  throw Error('Elysium RPC unavailable');
}

type Client = Awaited<ReturnType<typeof chain>>['rpc'];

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
  if (!rateAllowed(request.headers.get('CF-Connecting-IP') ?? 'direct')) return json({ error: 'Rate limit exceeded' }, 429);
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const path = new URL(request.url).pathname;
  if (path === '/health') return json({ status: 'ok', indexConfigured: Boolean(indexConfig(env)), mode: 'read-only' });
  if (path === '/markets/kinlend') return json(kinlend, 200, 300);
  if (path === '/protocols') return json({ protocols }, 200, 300);
  if (path === '/network') {
    try {
      const { latest } = await chain(env);
      return json({ chainId: mainnet.chainId, block: String(latest.number), timestamp: Number(latest.timestamp), status: 'connected' }, 200, 5);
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
    try { return await handle(request, env); }
    catch (error) {
      console.error(JSON.stringify({ event: 'api_error', message: error instanceof Error ? error.name : 'unknown' }));
      return json({ error: 'Read service unavailable' }, 503);
    }
  },
  async scheduled(_event: unknown, env: Env) {
    const { latest, rpc } = await chain(env);
    const mode = await updateIndex(env, rpc, latest.number!);
    const payload = { ...disabledStrategies(0), block: String(latest.number), index: mode };
    if (env.DB) await env.DB.prepare("INSERT INTO heartbeat VALUES ('strategy',?,?) ON CONFLICT(key) DO UPDATE SET checked_at=excluded.checked_at,payload=excluded.payload")
      .bind(new Date().toISOString(), JSON.stringify(payload)).run();
    console.log(JSON.stringify({ event: 'executor_heartbeat', ...payload }));
  },
};
