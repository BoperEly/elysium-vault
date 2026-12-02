import { readFile } from 'node:fs/promises';
import { createPublicClient, encodeDeployData, getAddress, http, keccak256, parseAbi, parseUnits, zeroAddress } from 'viem';

const cfg = JSON.parse(await readFile(new URL('../../deployments/testnet.json', import.meta.url)));
const client = createPublicClient({ transport: http(cfg.rpcUrl,{timeout:12000,retryCount:1}) });
if (cfg.chainId!==99801 || await client.getChainId()!==99801) throw Error('Wrong test network');
const block = await client.getBlock();
const urls = await Promise.all([cfg.explorerUrl, cfg.faucetUrl].map(async url => {
  try {
    const response = await fetch(url,{signal:AbortSignal.timeout(7000)});
    return { url, status:response.status };
  } catch { return {url,status:null}; }
}));
const requested = process.argv.slice(2);
const creationEnabled = requested.includes('--enable-testnet-creation');
const base = { chainId:cfg.chainId, gasCurrency:'test HYPE', block:String(block.number), urls, broadcast:false, creationEnabled };
const [guardianArg, wrappedArg, stableArg, assetRegistryArg, strategyRegistryArg] = requested.filter(x=>x!=='--enable-testnet-creation');
if (!guardianArg && !wrappedArg && !stableArg) {
  if (creationEnabled || assetRegistryArg || strategyRegistryArg) throw Error('Supply verified testnet assets and guardian for the constructor stage');
  const assets = await Promise.all(cfg.assets.map(async asset=>{
    const address=getAddress(asset.address);
    const code=await client.getCode({address,blockNumber:block.number});
    const decimals=await client.readContract({address,abi:parseAbi(['function decimals() view returns (uint8)']),functionName:'decimals',blockNumber:block.number});
    if (!code || keccak256(code)!==asset.runtimeHash || decimals!==asset.decimals) throw Error('Unexpected testnet asset runtime or decimals');
    return {symbol:asset.symbol,address,decimals,runtimeHash:asset.runtimeHash};
  }));
  console.log(JSON.stringify({...base,assets,assetStatus:'verified on testnet; public guardian required for unsigned calldata'},null,2));
} else {
  if (!guardianArg || !wrappedArg || !stableArg) throw Error('Supply guardian, test WHYPE and test USDC public addresses together');
  const [guardian,wrapped,stable] = [guardianArg,wrappedArg,stableArg].map(address=>getAddress(address));
  if (guardian===zeroAddress || wrapped===stable) throw Error('Invalid public addresses');
  const mainnet = JSON.parse(await readFile(new URL('../../deployments/mainnet.json',import.meta.url)));
  const prohibited = new Set(mainnet.assets.map(x=>x.address.toLowerCase()));
  if (prohibited.has(wrapped.toLowerCase()) || prohibited.has(stable.toLowerCase())) throw Error('Mainnet asset address rejected');
  const erc20 = parseAbi(['function decimals() view returns (uint8)','function symbol() view returns (string)','function deposit() payable']);
  for (const [address,expected] of [[wrapped,18],[stable,6]]) {
    const bytecode = await client.getCode({address,blockNumber:block.number});
    const decimals = await client.readContract({address,abi:erc20,functionName:'decimals',blockNumber:block.number});
    const reference=cfg.assets.find(asset=>asset.address.toLowerCase()===address.toLowerCase());
    if (!reference || !bytecode || keccak256(bytecode)!==reference.runtimeHash || decimals!==expected) {
      throw Error('Unexpected test asset '+address);
    }
  }
  await client.simulateContract({address:wrapped,abi:erc20,functionName:'deposit',account:guardian,value:0n,blockNumber:block.number});
  const artifact = async name => JSON.parse(await readFile(new URL(`../../out/${name}.sol/${name}.json`,import.meta.url)));
  const encode = async (name,args) => {
    const a = await artifact(name);
    return encodeDeployData({abi:a.abi,bytecode:a.bytecode.object,args});
  };
  const assets = await encode('AssetRegistry',[guardian,wrapped,stable,parseUnits('10',18),parseUnits('1000',6)]);
  const strategies = await encode('StrategyRegistry',[guardian,zeroAddress]);
  if (Boolean(assetRegistryArg) !== Boolean(strategyRegistryArg)) throw Error('Supply both registry addresses for the factory stage');
  let factory;
  if (assetRegistryArg && strategyRegistryArg) {
    const assetRegistry = getAddress(assetRegistryArg);
    const strategyRegistry = getAddress(strategyRegistryArg);
    const assetAbi = (await artifact('AssetRegistry')).abi;
    const strategyAbi = (await artifact('StrategyRegistry')).abi;
    const read = (address,abi,functionName,args) => client.readContract({address,abi,functionName,args,blockNumber:block.number});
    const [assetGuardian,wrapper,wrappedCap,stableCap,strategyGuardian,reviewer] = await Promise.all([
      read(assetRegistry,assetAbi,'guardian'),read(assetRegistry,assetAbi,'wrappedNative'),
      read(assetRegistry,assetAbi,'cap',[wrapped]),read(assetRegistry,assetAbi,'cap',[stable]),
      read(strategyRegistry,strategyAbi,'guardian'),read(strategyRegistry,strategyAbi,'reviewer'),
    ]);
    if (assetGuardian!==guardian || wrapper!==wrapped || wrappedCap!==parseUnits('10',18) ||
       stableCap!==parseUnits('1000',6) || strategyGuardian!==guardian || reviewer!==zeroAddress) {
      throw Error('Testnet registry state does not match the prepared configuration');
    }
    factory = await encode('VaultFactory',[assetRegistry,strategyRegistry,creationEnabled]);
  }
  console.log(JSON.stringify({...base,note:'Verify test token and registry deployment provenance separately.',
    from:guardian, testAssets:{wrapped,stable}, unsignedData:{assets,strategies,factory}},null,2));
}
