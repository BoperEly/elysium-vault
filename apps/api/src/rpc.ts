import { createPublicClient, http } from 'viem';
import { mainnet } from '@elysium/config';

export interface RpcEnv {
  RPC_URL?: string;
  RPC_FALLBACK?: string;
  RPC_RESERVE?: string;
}

export interface ProviderHealth {
  failures: number;
  retryAt: number;
  lastResult: 'ok' | 'rate-limited' | 'unavailable' | 'wrong-chain' | 'stale';
  lastVerified?: number;
  unbatched?: boolean;
}

export interface NetworkSample { chainId: number; block: string; timestamp: number }

// Every transport attempt, including batch fallback, shares this invocation's budget.
const maximumRequests = 24;
const baseBackoff = 15_000;
const maximumBackoff = 15 * 60_000;
const makeClient = (url: string, batch: boolean, fetchFn: typeof fetch) =>
  createPublicClient({ transport: http(url, { timeout: 5000, retryCount: 0, batch: batch ? { batchSize: 8, wait: 3 } : false, fetchFn }) });
export type RpcClient = ReturnType<typeof makeClient>;
type Latest = Awaited<ReturnType<RpcClient['getBlock']>>;

export function retryDeadline(value: string | null, now: number): number {
  if (!value) return 0;
  if (/^\d+$/.test(value)) {
    const deadline = now + Number(value) * 1000;
    return Number.isSafeInteger(deadline) ? deadline : Number.MAX_SAFE_INTEGER;
  }
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp > now ? timestamp : 0;
}

export function networkStatus(sample: NetworkSample, now = Date.now()) {
  const ageSeconds = Math.floor(now / 1000) - sample.timestamp;
  return { ...sample, ageSeconds, status: ageSeconds >= 0 && ageSeconds <= 120 ? 'connected' : 'stale' };
}

export function rpcPool(env: RpcEnv, previous: Record<number,ProviderHealth> = {}) {
  const urls = [...new Set([env.RPC_URL || mainnet.rpcUrl, env.RPC_FALLBACK, env.RPC_RESERVE]
    .filter((url): url is string => Boolean(url)))];
  const health: Record<number,ProviderHealth> = {};
  for (let i=0;i<urls.length;i++) if (previous[i]) health[i] = { ...previous[i] };
  let requests = 0;
  let network: NetworkSample | undefined;

  async function read<T>(operation: (rpc: RpcClient, latest: Latest) => Promise<T>) {
    for (const [provider,url] of urls.entries()) {
      if (health[provider]?.retryAt > Date.now() || requests >= maximumRequests) continue;
      let throttled = false;
      let transportFailed = false;
      let serverRetry = 0;
      let result: ProviderHealth['lastResult'] = 'unavailable';
      let unbatched = health[provider]?.unbatched ?? false;
      let verified = health[provider]?.lastVerified;
      const budgetedFetch: typeof fetch = async (input, init) => {
        if (throttled || requests >= maximumRequests) {
          transportFailed = true;
          throw Error('RPC requests paused for this invocation');
        }
        requests++;
        let response: Response;
        try { response = await fetch(input,init); }
        catch (error) { transportFailed = true; throw error; }
        if (response.status === 429 || response.status === 503) {
          throttled = response.status === 429;
          transportFailed = true;
          serverRetry = Math.max(serverRetry,retryDeadline(response.headers.get('Retry-After'),Date.now()));
        } else if (response.status >= 500) {
          transportFailed = true;
        }
        return response;
      };
      const tip = (rpc: RpcClient) => Promise.all([rpc.getChainId(),rpc.getBlock()]);
      try {
        let rpc = makeClient(url,!unbatched,budgetedFetch);
        let pair: Awaited<ReturnType<typeof tip>>;
        try { pair = await tip(rpc); }
        catch (error) {
          if (unbatched || transportFailed) throw error;
          unbatched = true;
          rpc = makeClient(url,false,budgetedFetch);
          pair = await tip(rpc);
        }
        const [chainId,latest] = pair;
        if (chainId !== mainnet.chainId) { result = 'wrong-chain'; throw Error('RPC chain mismatch'); }
        if (!latest.number || Math.abs(Date.now()/1000-Number(latest.timestamp)) > 120) {
          result = 'stale';
          throw Error('RPC tip unavailable');
        }
        verified = Date.now();
        const candidate = { chainId, block:String(latest.number), timestamp:Number(latest.timestamp) };
        if (!network || BigInt(candidate.block) >= BigInt(network.block)) network = candidate;
        const value = await operation(rpc,latest);
        if (transportFailed) throw Error('Incomplete upstream reads');
        health[provider] = {failures:0,retryAt:0,lastResult:'ok',lastVerified:verified,unbatched};
        return value;
      } catch {
        const failures = Math.min((health[provider]?.failures ?? 0)+1,12);
        health[provider] = {
          failures,retryAt:Math.max(serverRetry,Date.now()+Math.min(maximumBackoff,baseBackoff*2**(failures-1))),
          lastResult:throttled?'rate-limited':result,lastVerified:verified,unbatched,
        };
      }
    }
    throw Error('Elysium RPC unavailable');
  }
  return { read, health, network:()=>network, requests:()=>requests };
}
