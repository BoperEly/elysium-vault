import { readFile } from 'node:fs/promises';
import { createPublicClient, http } from 'viem';
import { disabledStrategies } from './engine.ts';

const config = JSON.parse(await readFile(new URL('../../deployments/mainnet.json', import.meta.url)));
const client = createPublicClient({ transport: http(config.rpcUrl, { timeout: 8000, retryCount: 2, retryDelay: 500 }) });
const network = await client.getChainId();
if (network !== config.chainId) throw Error('Elysium chain identity mismatch');
const block = await client.getBlock();
console.log(JSON.stringify({ ...disabledStrategies(0), chainId: network, block: String(block.number), at: new Date().toISOString() }));
