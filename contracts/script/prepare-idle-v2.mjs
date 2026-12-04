import { readFile, writeFile } from 'node:fs/promises';
import { createPublicClient, encodeDeployData, encodeFunctionData, getAddress, getContractAddress, http, isAddressEqual,
  keccak256, parseEther, parseAbi, erc20Abi, zeroAddress } from 'viem';

const load=async path=>JSON.parse(await readFile(new URL(path,import.meta.url)));
const [network,pins,artifact]=await Promise.all([
  load('../../deployments/mainnet.json'),load('../../deployments/kinlend-dependencies.json'),
  load('../../out/ErolendIdleFactoryV2.sol/ErolendIdleFactoryV2.json'),
]);
const owner=getAddress('0x45162dabf8cee402dc3d188feee048ceff54106e');
const cap=parseEther('0.02');
const rpc=createPublicClient({transport:http(network.rpcUrl,{timeout:12000,retryCount:1})});
const [chainId,block,gasPrice]=await Promise.all([rpc.getChainId(),rpc.getBlock(),rpc.getGasPrice()]);
if (chainId!==99901||!block.hash||Math.abs(Date.now()/1000-Number(block.timestamp))>90) throw Error('Elysium chain or block unavailable.');
const at={blockNumber:block.number};
const runtime=async address=>{
  const code=await rpc.getCode({address,...at});
  if (!code||code==='0x') throw Error('Missing expected runtime at '+address);
  return keccak256(code);
};
const implementation='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const beacon='0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const slotAddress=word=>word&&getAddress('0x'+word.slice(2).padStart(64,'0').slice(-40));
const market=pins.markets.find(item=>item.symbol==='WHYPE');
await Promise.all([market.loan,market.collateral].map(async pin=>{
  const address=pin.address;
  const [proxy,logic,impl,beaconAddress,decimals]=await Promise.all([
    runtime(address),runtime(pin.implementation),rpc.getStorageAt({address,slot:implementation,...at}).then(slotAddress),
    rpc.getStorageAt({address,slot:beacon,...at}).then(slotAddress),
    rpc.readContract({address,abi:erc20Abi,functionName:'decimals',...at}),
  ]);
  if (proxy!==pin.hash||logic!==pin.implementationHash||impl!==(pin.beacon?zeroAddress:pin.implementation)||
    beaconAddress!==(pin.beacon??zeroAddress)||decimals!==pin.decimals) throw Error('Canonical asset dependency changed.');
  if (pin.beacon) {
    const [hash,configured]=await Promise.all([runtime(pin.beacon),rpc.readContract({address:pin.beacon,
      abi:parseAbi(['function implementation() view returns (address)']),functionName:'implementation',...at})]);
    if (hash!==pin.beaconHash||configured!==pin.implementation) throw Error('Canonical USDC beacon changed.');
  }
}));
const fee=gasPrice*2n;
const data=encodeDeployData({abi:artifact.abi,bytecode:artifact.bytecode.object,args:[owner]});
const deploymentTx=process.env.EROLEND_IDLE_V2_DEPLOYMENT_TX;
const activationTx=process.env.EROLEND_IDLE_V2_ACTIVATION_TX;
const [nonce,balance,simulation]=await Promise.all([
  rpc.getTransactionCount({address:owner,...at}),rpc.getBalance({address:owner,...at}),
  rpc.call({account:owner,data,value:0n,...at}),
]);
if (!simulation.data||simulation.data.length!==artifact.deployedBytecode.object.length) throw Error('Constructor simulation failed.');
const runtimeHash=keccak256(simulation.data);
const activateData=encodeFunctionData({abi:artifact.abi,functionName:'setDepositsOpen',args:[true]});
const confirmed=async (hash,input,to)=>{
  if (!/^0x[\da-f]{64}$/i.test(hash)) throw Error('Invalid transaction hash.');
  const [tx,receipt]=await Promise.all([rpc.getTransaction({hash}),rpc.getTransactionReceipt({hash})]);
  const matchesDestination=to===null?tx.to===null:Boolean(tx.to&&isAddressEqual(tx.to,to));
  if (receipt.status!=='success'||!receipt.effectiveGasPrice||!isAddressEqual(tx.from,owner)||!matchesDestination||tx.input!==input||
    tx.value!==0n||tx.blockHash!==receipt.blockHash||block.number<=receipt.blockNumber||
    (await rpc.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash) throw Error('Transaction differs from the expected confirmed action.');
  return {receipt,cost:receipt.gasUsed*receipt.effectiveGasPrice};
};
let deployment,activation,release,spent=0n;
if (!deploymentTx) {
  if (activationTx) throw Error('The deployment receipt is required first.');
  const pendingNonce=await rpc.getTransactionCount({address:owner,blockTag:'pending'});
  if (nonce!==0||pendingNonce!==nonce) {
    throw Error('The original deployment nonce is no longer clear. Recover and verify the transaction hash before proceeding.');
  }
  const expectedAddress=getContractAddress({from:owner,nonce:BigInt(nonce)});
  const existingCode=await rpc.getCode({address:expectedAddress,...at});
  if (existingCode&&existingCode!=='0x') throw Error('The factory address already has code.');
  const [gas,activateGas]=await Promise.all([
    rpc.estimateGas({account:owner,data,value:0n,...at}),
    rpc.estimateGas({account:owner,to:expectedAddress,data:activateData,...at,stateOverride:[{address:expectedAddress,code:simulation.data}]}),
  ]);
  const gasLimit=(gas*12n+9n)/10n;
  const activationReserve=(activateGas*12n+9n)/10n*fee;
  if (gasLimit*fee+activationReserve>cap||balance<gasLimit*fee+activationReserve) throw Error('Deployment and activation exceed available gas budget.');
  deployment={from:owner,chainId,data,value:0n,nonce,gas:gasLimit,maxFeePerGas:fee,estimatedGas:gas,
    expectedAddress,activationReserveWei:activationReserve,maxPriorityFeePerGas:0n};
} else {
  const creation=await confirmed(deploymentTx,data,null);
  if (!creation.receipt.contractAddress) throw Error('Missing factory in deployment receipt.');
  const address=getAddress(creation.receipt.contractAddress);
  if (await runtime(address)!==runtimeHash) throw Error('Factory runtime mismatch.');
  const read=functionName=>rpc.readContract({address,abi:artifact.abi,functionName,...at});
  const [admin,version,open]=await Promise.all([read('administrator'),read('VERSION'),read('depositsOpen')]);
  if (!isAddressEqual(admin,owner)||version!==2n) throw Error('Unexpected factory identity.');
  spent=creation.cost;
  if (spent>cap) throw Error('Deployment exceeded the approved budget.');
  if (activationTx) {
    const opened=await confirmed(activationTx,activateData,address);
    spent+=opened.cost;
    if (spent>cap||!open||opened.receipt.blockNumber<creation.receipt.blockNumber) throw Error('Activation or gas-cap verification failed.');
    release={address,runtimeHash,blockNumber:creation.receipt.blockNumber,deploymentTx,activationTx};
  } else {
    if (open) throw Error('Provide the confirmed activation transaction hash.');
    const request={account:owner,to:address,data:activateData,value:0n};
    await rpc.call({...request,...at});
    const gas=(await rpc.estimateGas({...request,...at})*12n+9n)/10n;
    if (balance<gas*fee||spent+gas*fee>cap) throw Error('Activation exceeds the remaining gas budget.');
    activation={from:owner,chainId,to:address,data:activateData,value:0n,gas,maxFeePerGas:fee,maxPriorityFeePerGas:0n};
  }
}
if ((await rpc.getBlock(at)).hash!==block.hash) throw Error('The quote block changed.');
const output=JSON.stringify({owner,chainId,quoteBlock:block.number,quoteTime:Number(block.timestamp),balance,cap,spent,
  runtimeHash, deployment,activation,release},(_,v)=>typeof v==='bigint'?v.toString():v,2);
if (process.argv.includes('--write')) await writeFile(new URL('../../.tools/erolend-idle-v2-release.json',import.meta.url),output+'\n');
console.log(JSON.stringify({owner,chainId,quoteBlock:String(block.number),balance:String(balance),runtimeHash,
  deployment:deployment&&{...deployment,dataHash:keccak256(data),data:undefined},activation,release},(_,v)=>typeof v==='bigint'?v.toString():v,2));
