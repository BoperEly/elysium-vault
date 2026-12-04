import { readFile, writeFile } from 'node:fs/promises';
import { createPublicClient, encodeDeployData, encodeFunctionData, erc20Abi, formatEther, getAddress,
  getContractAddress, http, keccak256, parseAbi, parseEther, zeroAddress } from 'viem';

const load=async path=>JSON.parse(await readFile(new URL(path,import.meta.url)));
const existing=await load('../../deployments/evle-mainnet.json').catch(error=>{
  if (error.code==='ENOENT') return null;
  throw error;
});
if (existing?.deploymentTx) throw Error('EVLE already deployed. Use the confirmed deployment record.');
const [network,assetEvidence,artifact]=await Promise.all([
  load('../../deployments/mainnet.json'),load('../../deployments/kinlend-dependencies.json'),
  load('../../out/EvleMarket.sol/EvleMarket.json'),
]);
const owner=getAddress('0x45162dabf8cee402dc3d188feee048ceff54106e');
const clients=[network.rpcUrl,'https://elysium.drpc.org'].map(transport=>createPublicClient({transport:http(transport,{timeout:12_000,retryCount:1})}));
const [primary,secondary]=clients;
const [a,b]=await Promise.all(clients.map(rpc=>rpc.getBlock()));
const blockNumber=a.number<b.number?a.number:b.number;
const at={blockNumber};
const [loan,collateral]=network.assets;
const sample=assetEvidence.markets.find(item=>item.collateral.address===collateral.address);
const slotImpl='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const slotBeacon='0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const slotAddress=word=>word&&getAddress('0x'+word.slice(2).padStart(64,'0').slice(-40));
async function verifyAssets(rpc) {
  const [chain,block]=await Promise.all([rpc.getChainId(),rpc.getBlock(at)]);
  if (chain!==99901||!block.hash||Math.abs(Date.now()/1000-Number(block.timestamp))>90) throw Error('Invalid Elysium observation.');
  const codeHash=async address=>{
    const code=await rpc.getCode({address,...at});
    if (!code||code==='0x') throw Error('Missing token dependency runtime.');
    return keccak256(code);
  };
  await Promise.all([sample.loan,sample.collateral].map(async pin=>{
    const address=pin.address;
    const [proxy,implementation,expectedLogic,beacon,decimals]=await Promise.all([
      codeHash(address),rpc.getStorageAt({address,slot:slotImpl,...at}).then(slotAddress),codeHash(pin.implementation),
      rpc.getStorageAt({address,slot:slotBeacon,...at}).then(slotAddress),rpc.readContract({address,abi:erc20Abi,functionName:'decimals',...at}),
    ]);
    if (implementation!==(pin.beacon?zeroAddress:pin.implementation)||beacon!==(pin.beacon??zeroAddress)||
      proxy!==pin.hash||expectedLogic!==pin.implementationHash||decimals!==pin.decimals) throw Error('Token dependency changed.');
    if (pin.beacon) {
      const [hash,logic]=await Promise.all([codeHash(beacon),rpc.readContract({address:beacon,
        abi:parseAbi(['function implementation() view returns(address)']),functionName:'implementation',...at})]);
      if (hash!==pin.beaconHash||logic!==pin.implementation) throw Error('USDC beacon changed.');
    }
  }));
  return block.hash;
}
const [hash,otherHash]=await Promise.all(clients.map(verifyAssets));
if (hash!==otherHash||sample.loan.address!==loan.address) throw Error('Independent checks disagree.');
const data=encodeDeployData({abi:artifact.abi,bytecode:artifact.bytecode.object,args:[owner]});
const tx={account:owner,data,value:0n,...at};
const [gas,runtime,price,nonce,pending,secondaryPending,balance]=await Promise.all([
  primary.estimateGas(tx),primary.call(tx),primary.getGasPrice(),primary.getTransactionCount({address:owner,...at}),
  primary.getTransactionCount({address:owner,blockTag:'pending'}),secondary.getTransactionCount({address:owner,blockTag:'pending'}),
  primary.getBalance({address:owner,...at}),
]);
// The authorized wallet already used nonces 0 and 1 for Idle Vault V2.
if (!runtime.data||runtime.data.length!==artifact.deployedBytecode.object.length||nonce!==2||pending!==nonce||secondaryPending!==nonce) {
  throw Error('Constructor simulation failed or the original EVLE nonce is no longer clear. Reconcile the wallet before proceeding.');
}
const expectedAddress=getContractAddress({from:owner,nonce:BigInt(nonce)});
const [firstCode,secondCode]=await Promise.all(clients.map(rpc=>rpc.getCode({address:expectedAddress,blockTag:'pending'})));
if ([firstCode,secondCode].some(code=>code&&code!=='0x')) throw Error('EVLE already has runtime at the expected address.');
const supplyOnlyData=encodeFunctionData({abi:artifact.abi,functionName:'setEntry',args:[true,false]});
const supplyGas=await primary.estimateGas({account:owner,to:expectedAddress,data:supplyOnlyData,...at,
  stateOverride:[{address:expectedAddress,code:runtime.data}]});
const gasLimit=(gas*12n+9n)/10n;
const cap=parseEther('0.003');
const maxFeePerGas=cap/gasLimit<price*2n?cap/gasLimit:price*2n;
const maximum=gasLimit*maxFeePerGas;
const quote=await secondary.getBlock(at);
if ((price*12n+9n)/10n>maxFeePerGas||balance<maximum||quote.hash!==hash) throw Error('Gas budget or block check failed.');
const result={owner,chainId:99901,blockNumber,blockHash:hash,quoteTime:Number(quote.timestamp),cap,spent:0n,
  expectedAddress,administrator:owner,supplyOpen:false,borrowingOpen:false,riskSource:null,runtimeHash:keccak256(runtime.data),
  gasPriceWei:price,estimatedDeploymentGas:gas,estimatedSupplyOnlyActivationGas:supplyGas,
  estimatedDeploymentHype:formatEther(gas*price),maximumDeploymentHype:formatEther(maximum),
  deployment:{from:owner,chainId:99901,nonce,data,value:'0',gas:gasLimit,maxFeePerGas,expectedAddress},
};
const json=value=>JSON.stringify(value,(_,v)=>typeof v==='bigint'?String(v):v,2);
if (process.argv.includes('--write')) await writeFile(new URL('../../.tools/evle-unsigned.json',import.meta.url),json(result)+'\n');
console.log(json({...result,deployment:{...result.deployment,data:undefined,dataHash:keccak256(data)}}));
