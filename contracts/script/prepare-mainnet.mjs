import { readFile } from 'node:fs/promises';
import { createPublicClient, encodeDeployData, getAddress, http, isAddress, keccak256, parseAbi, zeroAddress } from 'viem';

const manifest = JSON.parse(await readFile(new URL('../../deployments/mainnet.json', import.meta.url)));
if (manifest.chainId !== 99901 || manifest.depositsEnabled || manifest.factory) throw Error('Unexpected production manifest');
const rpcUrl = process.env.CANDIDATE_RPC ?? manifest.rpcUrl;
if (![manifest.rpcUrl, 'https://elysium.drpc.org'].includes(rpcUrl)) throw Error('Unverified Mainnet RPC');
const rpc = createPublicClient({ transport: http(rpcUrl, { timeout: 8000, retryCount: 1 }) });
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

const names = ['AssetRegistry', 'StrategyRegistry', 'ProductionCandidateFactory'];
const artifacts = await Promise.all(names.map(async name =>
  JSON.parse(await readFile(new URL(`../../out/${name}.sol/${name}.json`, import.meta.url)))));
const fingerprints = Object.fromEntries(artifacts.map(({bytecode,deployedBytecode},i)=>[names[i],{
  initCodeHash:keccak256(bytecode.object), runtimeTemplateHash:keccak256(deployedBytecode.object),
  runtimeBytes:(deployedBytecode.object.length - 2) / 2,
}]));
const guard = process.env.CANDIDATE_GUARDIAN;
const review = process.env.CANDIDATE_REVIEW_COMMITMENT;
const assetRegistry = process.env.CANDIDATE_ASSET_REGISTRY;
const strategyRegistry = process.env.CANDIDATE_STRATEGY_REGISTRY;
const canonical = Object.fromEntries(manifest.assets.map(token=>[token.symbol,getAddress(token.address.toLowerCase())]));
const validAddress = value => typeof value === 'string' && isAddress(value) && value !== zeroAddress;
if (guard !== undefined && !validAddress(guard)) throw Error('Invalid public guardian address');
if ([assetRegistry,strategyRegistry,review].some(value=>value !== undefined) &&
    (!validAddress(assetRegistry) || !validAddress(strategyRegistry) || !/^0x[\da-f]{64}$/i.test(review ?? '') || BigInt(review) === 0n)) {
  throw Error('Both public registry addresses and a nonzero review commitment are required for the factory payload');
}
const args = [guard ? [guard,canonical.WHYPE,canonical.USDC,10n**19n,1_000_000_000n] : null,
  guard ? [guard,zeroAddress] : null, review ? [assetRegistry,strategyRegistry,review] : null];
const unsigned = artifacts.map(({abi,bytecode},i)=>args[i] && encodeDeployData({abi,bytecode:bytecode.object,args:args[i]}));
const loopback = process.env.CANDIDATE_ANVIL;
let estimates = null;
const gasPrice = await rpc.getGasPrice();
if (loopback) {
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(loopback) || unsigned.some(data=>data === null)) {
    throw Error('Gas rehearsal requires loopback Anvil and complete constructor arguments');
  }
  const local = createPublicClient({transport:http(loopback,{timeout:10000,retryCount:0})});
  if (await local.getChainId() !== 31337 || !/anvil/i.test(await local.request({method:'web3_clientVersion'}))) {
    throw Error('Unexpected rehearsal chain');
  }
  const [account] = await local.request({method:'eth_accounts'});
  estimates = Object.fromEntries(await Promise.all(unsigned.map(async (data,i)=>{
    const gas = await local.estimateGas({account,data});
    return [names[i],{gas:String(gas),quotedCostWei:String(gas*gasPrice)}];
  })));
}
console.log(JSON.stringify({
  chainId: manifest.chainId, block: String(block.number), baseFeeWei: String(block.baseFeePerGas),
  gasPriceWei: String(gasPrice), fingerprints, creationEnabled: false, reviewer: zeroAddress,
  guardian: guard ?? null, feeRecipient: null, broadcast: false, estimates,
  unsigned: Object.fromEntries(names.map((name,i)=>[name, unsigned[i] && {value:'0', data:unsigned[i]}])),
}, null, 2));
