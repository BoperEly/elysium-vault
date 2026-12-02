import { readFile } from 'node:fs/promises';
import { createPublicClient, encodeDeployData, getAddress, http, isHash, keccak256, parseAbi, parseUnits, zeroAddress } from 'viem';
import { verifyTestnetAsset } from '../../packages/config/src/testnet-assets.ts';

const cfg = JSON.parse(await readFile(new URL('../../deployments/testnet.json', import.meta.url)));
const client = createPublicClient({ transport: http(cfg.rpcUrl,{timeout:12000,retryCount:1}) });
if (cfg.chainId!==99801 || await client.getChainId()!==99801) throw Error('Wrong test network');
const block = await client.getBlock();
const requested = process.argv.slice(2);
const urls = requested.length ? [] : await Promise.all([cfg.explorerUrl, cfg.faucetUrl].map(async url => {
  try {
    const response = await fetch(url,{signal:AbortSignal.timeout(7000)});
    return { url, status:response.status, retryAfter:response.headers.get('Retry-After') };
  } catch { return {url,status:null}; }
}));
const verifying = requested.includes('--verify-deployment');
const creationEnabled = verifying || requested.includes('--enable-testnet-creation');
const base = { chainId:cfg.chainId, gasCurrency:'test HYPE', block:String(block.number), urls, broadcast:false, creationEnabled };
const argumentsForStage = requested.filter(x=>!['--enable-testnet-creation','--verify-deployment'].includes(x));
if (!(verifying ? [6] : [0,3,5]).includes(argumentsForStage.length) || argumentsForStage.some(x=>x.startsWith('--'))) {
  throw Error('Pass the guardian and assets, optional registries, or all three receipts in verification mode');
}
const [guardianArg, wrappedArg, stableArg, assetRegistryArg, strategyRegistryArg, factoryTx] = argumentsForStage;
if (!guardianArg && !wrappedArg && !stableArg) {
  if (creationEnabled || assetRegistryArg || strategyRegistryArg) throw Error('Supply verified testnet assets and guardian for the constructor stage');
  const assets = await Promise.all(cfg.assets.map(async asset=>{
    await verifyTestnetAsset(client,asset,block.number);
    return asset;
  }));
  console.log(JSON.stringify({...base,assets,assetStatus:'verified on testnet; public guardian required for unsigned calldata'},null,2));
} else {
  if (!guardianArg || !wrappedArg || !stableArg) throw Error('Supply guardian, test WHYPE and test USDC public addresses together');
  const [guardian,wrapped,stable] = [guardianArg,wrappedArg,stableArg].map(address=>getAddress(address));
  if (guardian===zeroAddress || wrapped===stable) throw Error('Invalid public addresses');
  const mainnet = JSON.parse(await readFile(new URL('../../deployments/mainnet.json',import.meta.url)));
  const prohibited = new Set(mainnet.assets.map(x=>x.address.toLowerCase()));
  if (prohibited.has(wrapped.toLowerCase()) || prohibited.has(stable.toLowerCase())) throw Error('Mainnet asset address rejected');
  const erc20 = parseAbi(['function deposit() payable']);
  for (const [address,expected] of [[wrapped,18],[stable,6]]) {
    const reference=cfg.assets.find(asset=>asset.address.toLowerCase()===address.toLowerCase());
    if (!reference || reference.decimals!==expected) {
      throw Error('Unexpected test asset '+address);
    }
    await verifyTestnetAsset(client,reference,block.number);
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
  const verifyCreation = async (hash,data) => {
    if (!isHash(hash)) throw Error('Invalid testnet transaction hash');
    const [receipt,tx] = await Promise.all([client.getTransactionReceipt({hash}),client.getTransaction({hash})]);
    if (receipt.status!=='success' || !receipt.contractAddress || tx.to!==null || tx.from.toLowerCase()!==guardian.toLowerCase() ||
      tx.value!==0n || tx.input.toLowerCase()!==data.toLowerCase() || receipt.blockNumber > block.number) {
      throw Error('Receipt or exact deployment input does not match the prepared transaction');
    }
    const address=getAddress(receipt.contractAddress);
    const [deployed,current,canonical] = await Promise.all([
      client.getCode({address,blockNumber:receipt.blockNumber}),client.getCode({address,blockNumber:block.number}),
      client.getBlock({blockNumber:receipt.blockNumber}),
    ]);
    if (!deployed || !current || deployed!==current || canonical.hash!==receipt.blockHash) {
      throw Error('Testnet runtime changed or the receipt is not canonical');
    }
    return {address, hash:keccak256(current), txHash:hash, block:receipt.blockNumber};
  };
  let assetEvidence;
  let strategyEvidence;
  if (verifying) {
    if (![assetRegistryArg,strategyRegistryArg,factoryTx].every(isHash)) throw Error('Pass the three deployment transaction hashes');
    [assetEvidence,strategyEvidence] = await Promise.all([
      verifyCreation(assetRegistryArg,assets),verifyCreation(strategyRegistryArg,strategies),
    ]);
  }
  let factory;
  if (assetRegistryArg && strategyRegistryArg) {
    const assetRegistry = assetEvidence?.address ?? getAddress(assetRegistryArg);
    const strategyRegistry = strategyEvidence?.address ?? getAddress(strategyRegistryArg);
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
  if (verifying) {
    const evidence=await verifyCreation(factoryTx,factory);
    const factoryAbi=(await artifact('VaultFactory')).abi;
    const [factoryAssets,factoryStrategies,enabled]=await Promise.all(['assets','strategies','creationEnabled'].map(functionName=>
      client.readContract({address:evidence.address,abi:factoryAbi,functionName,blockNumber:block.number})));
    if (!enabled || factoryAssets!==assetEvidence.address || factoryStrategies!==strategyEvidence.address) {
      throw Error('Factory state does not match the verified registries');
    }
    if (assetEvidence.block>evidence.block || strategyEvidence.block>evidence.block) throw Error('Inconsistent transaction ordering');
    console.log(JSON.stringify({...base,verification:{
      approved:false,chainId:99801,guardian,deploymentBlock:Number(evidence.block),factory:evidence.address,
      assetRegistry:assetEvidence.address,strategyRegistry:strategyEvidence.address,
      factoryHash:evidence.hash,assetRegistryHash:assetEvidence.hash,strategyRegistryHash:strategyEvidence.hash,
      factoryTx:evidence.txHash,assetRegistryTx:assetEvidence.txHash,strategyRegistryTx:strategyEvidence.txHash,
    }},null,2));
  } else {
    const gasPrice=await client.getGasPrice();
    const balance=await client.getBalance({address:guardian,blockNumber:block.number});
    const unsignedTransactions=await Promise.all(Object.entries({assets,strategies,factory}).filter(([,data])=>data).map(async ([stage,data])=>{
      let gas;
      let estimate;
      try {
        gas=await client.estimateGas({account:guardian,data});
        estimate='rpc';
      } catch {
        try {
          gas=await client.estimateGas({account:guardian,data,stateOverride:[{address:guardian,balance:parseUnits('10',18)}]});
          estimate='rpc with disposable balance override';
        } catch { estimate='unavailable'; }
      }
      return {stage,chainId:99801,from:guardian,value:'0x0',data,dataHash:keccak256(data),
        estimate,gas:gas?.toString()??null,feeWei:gas===undefined?null:(gas*gasPrice).toString()};
    }));
    console.log(JSON.stringify({...base,from:guardian,testAssets:{wrapped,stable},gasPriceWei:String(gasPrice),
      balanceWei:String(balance),unsignedTransactions,unsignedData:{assets,strategies,factory}},null,2));
  }
}
