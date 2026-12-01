import { readFile } from 'node:fs/promises';
import { createPublicClient, http } from 'viem';

const settings = JSON.parse(await readFile(new URL('../../deployments/testnet.json', import.meta.url)));
const rpc = createPublicClient({ transport: http(settings.rpcUrl, { timeout: 10000, retryCount: 1 }) });
if (await rpc.getChainId() !== settings.chainId) throw Error('Unexpected testnet chain');
const first = await rpc.getBlockNumber({ cacheTime: 0 });
await new Promise(resolve => setTimeout(resolve, 2000));
const second = await rpc.getBlockNumber({ cacheTime: 0 });
if (second <= first) throw Error('Testnet tip did not advance');
console.log({ chainId: settings.chainId, first: Number(first), second: Number(second), mode: 'read-only' });
