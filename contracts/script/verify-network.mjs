import { createPublicClient, http, parseAbi, getAddress, keccak256 } from 'viem';
import { readFile } from 'node:fs/promises';

const manifest = JSON.parse(await readFile(new URL('../../deployments/mainnet.json', import.meta.url)));
const rpc = createPublicClient({ transport: http(manifest.rpcUrl, { timeout: 12000, retryCount: 1 }) });
if (await rpc.getChainId() !== manifest.chainId) throw Error('Unexpected Elysium mainnet chain');
const initial = await rpc.getBlock();
await new Promise(resolve => setTimeout(resolve, 1500));
const latest = await rpc.getBlock();
if (latest.number <= initial.number) throw Error('Mainnet tip did not advance');
const blockNumber = latest.number;
const addresses = manifest.assets.map(x => getAddress(x.address.toLowerCase()));
for (const [i, address] of addresses.entries()) {
  const bytecode = await rpc.getCode({address, blockNumber});
  const decimals = await rpc.readContract({ address, abi: parseAbi(['function decimals() view returns (uint8)']), functionName: 'decimals', blockNumber });
  if (!bytecode || decimals !== manifest.assets[i].decimals) throw Error('Canonical asset verification failed');
  console.log(manifest.assets[i].symbol, address, decimals, (bytecode.length - 2) / 2);
}
const protocols = JSON.parse(await readFile(new URL('../../deployments/protocols.json', import.meta.url)));
for (const protocol of protocols.filter(p => p.bytecode === 'verified-bytecode')) {
  for (const [name, raw] of Object.entries(protocol.addresses)) {
    const address = getAddress(raw.toLowerCase());
    const code = await rpc.getCode({ address, blockNumber });
    if (!code || code === '0x') throw Error(protocol.name + ' missing bytecode at ' + name);
    if (protocol.runtime?.[name] && keccak256(code) !== protocol.runtime[name].keccak256) {
      throw Error(protocol.name + ' runtime bytecode changed at ' + name);
    }
  }
}
const v2 = protocols.find(x => x.name === 'Uniswap V2').addresses;
const v2Pair = await rpc.readContract({ address: v2.factory, abi: parseAbi(['function getPair(address,address) view returns (address)']), functionName: 'getPair', args: addresses, blockNumber });
const tokenAbi = parseAbi(['function token0() view returns (address)', 'function token1() view returns (address)', 'function getReserves() view returns (uint112,uint112,uint32)', 'function totalSupply() view returns (uint256)']);
if (BigInt(v2Pair)) {
  const [token0, token1, reserves, supply] = await Promise.all(['token0','token1','getReserves','totalSupply'].map(functionName =>
    rpc.readContract({ address: v2Pair, abi: tokenAbi, functionName, blockNumber })));
  console.log('Uniswap V2 pair', v2Pair, token0, token1, String(reserves[0]), String(reserves[1]), String(supply));
  const wrapped = await rpc.readContract({address: v2.router, abi: parseAbi(['function WETH() view returns (address)']), functionName:'WETH',blockNumber});
  if (wrapped !== addresses[1]) throw Error('V2 router uses a different wrapped native token');
}
const v3 = protocols.find(x => x.name === 'Uniswap V3').addresses;
for (const fee of [100, 500, 3000, 10000]) {
  const address = await rpc.readContract({address:v3.factory,abi:parseAbi(['function getPool(address,address,uint24) view returns (address)']),functionName:'getPool',args:[...addresses,fee],blockNumber});
  if (!BigInt(address)) continue;
  const liquidity = await rpc.readContract({address,abi:parseAbi(['function liquidity() view returns (uint128)']),functionName:'liquidity',blockNumber});
  console.log('Uniswap V3 pool tier',fee,address,'active liquidity',String(liquidity));
}
console.log('Mainnet',manifest.chainId,'block',String(latest.number),new Date(Number(latest.timestamp)*1000).toISOString(), 'block delta',String(latest.number-initial.number));
const testnet = createPublicClient({ transport: http('https://testnet-rpc.elysium.kinetiq.xyz', {timeout:8000,retryCount:0}) });
try {
  const id = await testnet.getChainId();
  const first = await testnet.getBlockNumber({cacheTime:0});
  await new Promise(resolve => setTimeout(resolve, 1400));
  const second = await testnet.getBlockNumber({cacheTime:0});
  if (id !== 99801 || second <= first) throw Error('Testnet identity or liveness did not pass');
  console.log('Testnet',id,String(first),String(second));
} catch (error) {
  console.warn('Testnet unavailable:',error.message);
}
