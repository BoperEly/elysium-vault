import { keccak256, parseAbi, zeroAddress } from 'viem';
import deployment from '../../../deployments/evle-mainnet.json';
import type { RpcClient } from './rpc';

const marketAbi = parseAbi([
  'function riskSource() view returns (address)',
  'function riskSourceHash() view returns (bytes32)',
]);
const riskAbi = parseAbi([
  'function prices() view returns (uint256,uint256,uint256,uint256)',
  'function liquidationDepth() view returns (uint256,uint256)',
]);
const checks = (status: string) => ({oracle:status, sequencer:status, liquidation:status, debtCapacityMicroUSDC:null});
export const unavailableEvleRisk = () => checks('unavailable');

export async function sampleEvleRisk(rpc: RpcClient, blockNumber: bigint, timestamp: bigint, approvedHash?: string) {
  const market = {address: deployment.address as `0x${string}`, blockNumber};
  const [code, source, hash] = await Promise.all([
    rpc.getCode(market),
    rpc.readContract({...market, abi:marketAbi, functionName:'riskSource'}),
    rpc.readContract({...market, abi:marketAbi, functionName:'riskSourceHash'}),
  ]);
  if (!code || keccak256(code) !== deployment.runtimeHash) return unavailableEvleRisk();
  if (source === zeroAddress) return checks('unconfigured');
  if (hash !== approvedHash) return checks('unqualified');
  const risk = {address:source, blockNumber};
  const runtime = await rpc.getCode(risk);
  if (!runtime || keccak256(runtime) !== hash) return checks('unqualified');

  const fresh = (observedAt: bigint) => observedAt > 0n && observedAt <= timestamp && timestamp - observedAt <= 300n;
  const [prices, depth] = await Promise.all([
    rpc.readContract({...risk, abi:riskAbi, functionName:'prices'}).catch(() => null),
    rpc.readContract({...risk, abi:riskAbi, functionName:'liquidationDepth'}).catch(() => null),
  ]);
  const low = prices && (prices[0] < prices[1] ? prices[0] : prices[1]);
  const high = prices && (prices[0] > prices[1] ? prices[0] : prices[1]);
  const validPrices = prices && low && high && high <= 10n**24n && (high-low)*10_000n <= low*200n &&
    fresh(prices[2]) && fresh(prices[3]);
  const capacity = depth && fresh(depth[1]) ? depth[0] : null;
  return {oracle:validPrices?'verified':'unavailable', sequencer:prices?'verified_by_policy':'unavailable',
    liquidation:capacity===null?'unavailable':capacity>=1_000_000n?'observed':'insufficient',
    debtCapacityMicroUSDC:capacity?.toString()??null};
}
