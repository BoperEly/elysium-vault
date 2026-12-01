import { readFile } from 'node:fs/promises';
import { createPublicClient, getAddress, http, parseAbi, zeroAddress } from 'viem';

const manifest = JSON.parse(await readFile(new URL('../../deployments/mainnet.json', import.meta.url)));
if (manifest.chainId !== 99901 || manifest.depositsEnabled || manifest.factory) throw Error('Unexpected production manifest');
const rpc = createPublicClient({ transport: http(manifest.rpcUrl, { timeout: 8000, retryCount: 1 }) });
if (await rpc.getChainId() !== manifest.chainId) throw Error('Unexpected RPC chain');
const block = await rpc.getBlock();
for (const token of manifest.assets) {
  const address = getAddress(token.address.toLowerCase());
  const [code, decimals] = await Promise.all([
    rpc.getCode({ address, blockNumber: block.number }),
    rpc.readContract({ address, abi: parseAbi(['function decimals() view returns (uint8)']),
      functionName: 'decimals', blockNumber: block.number }),
  ]);
  if (!code || decimals !== token.decimals) throw Error('Failed to verify canonical ' + token.symbol);
}

const codeSizes = {};
for (const name of ['AssetRegistry', 'StrategyRegistry', 'VaultFactory']) {
  try {
    const artifact = JSON.parse(await readFile(new URL(`../../out/${name}.sol/${name}.json`, import.meta.url)));
    codeSizes[name] = (artifact.deployedBytecode.object.length - 2) / 2;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    codeSizes[name] = null;
  }
}
console.log(JSON.stringify({
  chainId: manifest.chainId, block: String(block.number), baseFeeWei: String(block.baseFeePerGas),
  gasPriceWei: String(await rpc.getGasPrice()), codeSizes, creationEnabled: false, reviewer: zeroAddress,
  guardian: 'owner approval required', feeRecipient: null, broadcast: false,
}, null, 2));
