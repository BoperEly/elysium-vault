import { readFile } from 'node:fs/promises';
import { createPublicClient, http } from 'viem';
import { disabledStrategies } from './engine.ts';

const config = JSON.parse(await readFile(new URL('../../deployments/mainnet.json', import.meta.url)));
let verified;
for (const [slot, endpoint] of [config.rpcUrl, process.env.ELYSIUM_READ_FALLBACK].entries()) {
  if (!endpoint) continue;
  const client = createPublicClient({ transport: http(endpoint, { timeout: 8000, retryCount: 1, retryDelay: 500 }) });
  try {
    const chainId = await client.getChainId();
    if (chainId !== config.chainId) continue;
    const block = await client.getBlock();
    if (!block.number || Math.abs(Date.now()/1000-Number(block.timestamp)) > 120) continue;
    verified = { chainId, block:String(block.number), provider:slot === 0 ? 'primary' : 'fallback' };
    break;
  } catch {
    // Continue to the configured read-only fallback.
  }
}
if (!verified) throw Error('Circuit open: no fresh Elysium RPC');
console.log(JSON.stringify({ ...disabledStrategies(0), ...verified, at: new Date().toISOString() }));
