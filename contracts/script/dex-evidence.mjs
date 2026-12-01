import { readFile, writeFile } from 'node:fs/promises';
import { createPublicClient, getAddress, http, parseAbi, parseAbiItem, zeroAddress } from 'viem';

const read = async name => JSON.parse(await readFile(new URL('../../deployments/'+name,import.meta.url)));
const [network, protocols, kinlend] = await Promise.all(['mainnet.json','protocols.json','kinlend-evidence.json'].map(read));
const rpc = createPublicClient({transport:http(process.env.ELYSIUM_READ_RPC||network.rpcUrl,{timeout:12000,retryCount:1})});
if (await rpc.getChainId()!==99901) throw Error('Wrong network');
const block = await rpc.getBlock(process.env.EVIDENCE_BLOCK ? {blockNumber:BigInt(process.env.EVIDENCE_BLOCK)} : {});
const blockNumber = block.number;
const [usdc,whype] = network.assets.map(a=>getAddress(a.address));
const [v2,v3,v4] = ['Uniswap V2','Uniswap V3','Uniswap V4'].map(n=>protocols.find(p=>p.name===n).addresses);
const quoter = '0x204FAca1764B154221e35c0d20aBb3c525710498';
const lens = '0x27eD73aE0652fdCf71d6793412A7525f32bE9dfE';
const nest = {id:'0x7bc032d75b742560db1a08dad3599623e39beae42856b592e132c0b498a62752',
  hook:'0xba9d1f542e82289aa658049aaa8c575340d43de3'};
const abi = parseAbi([
  'function allPairsLength() view returns(uint256)', 'function allPairs(uint256) view returns(address)',
  'function token0() view returns(address)', 'function token1() view returns(address)',
  'function getReserves() view returns(uint112,uint112,uint32)', 'function getPool(address,address,uint24) view returns(address)',
  'function liquidity() view returns(uint128)', 'function fee() view returns(uint24)',
  'function balanceOf(address) view returns(uint256)', 'function getLiquidity(bytes32) view returns(uint128)',
  'function getSlot0(bytes32) view returns(uint160,int24,uint24,uint24)',
  'function observe(uint32[]) view returns(int56[],uint160[])',
  'struct Quote { address tokenIn; address tokenOut; uint256 amountIn; uint24 fee; uint160 sqrtPriceLimitX96; }',
  'function quoteExactInputSingle(Quote) returns(uint256,uint160,uint32,uint256)',
]);
const mc = '0xcA11bde05977b3631167028862bE2a173976CA11';
const call = (address,functionName,...args) => rpc.readContract({address,abi,functionName,args,blockNumber});
const optional = async work => { try { return await work(); } catch { return null; } };
async function batch(rows) {
  const out=[];
  for (let i=0;i<rows.length;i+=25) out.push(...await rpc.multicall({ multicallAddress:mc, blockNumber,
    contracts:rows.slice(i,i+25).map(([address,functionName,...args])=>({address,abi,functionName,args})) }));
  return out.map(item=>item.status==='success'?item.result:null);
}
const count = Number(await call(v2.factory,'allPairsLength'));
if (!Number.isSafeInteger(count) || count>2000) throw Error('V2 scan exceeds research budget');
const pairs=await batch(Array.from({length:count},(_,index)=>[v2.factory,'allPairs',BigInt(index)]));
const pairResults=await batch(pairs.filter(Boolean).flatMap(address=>[[address,'token0'],[address,'token1'],[address,'getReserves']]));
const v2Candidates=pairs.filter(Boolean).flatMap((address,index)=>{
  const [a,b,reserves]=pairResults.slice(index*3,index*3+3);
  if (!reserves || (a!==usdc && b!==usdc)) return [];
  const stable=a===usdc ? reserves[0]:reserves[1];
  const other=a===usdc ? reserves[1]:reserves[0];
  const quotes=[100n,1000n].map(size=>{
    const input=size*1_000_000n, feeInput=input*997n;
    return {usdc:size,output:feeInput*other/(stable*1000n+feeInput),
      curveAndFeeBps:Number(10000n-997n*stable*10000n/(stable*1000n+feeInput))};
  });
  return [{address,pair:[a,b],reserveUSDC:stable,otherReserve:other,quotes}];
}).sort((a,b)=>a.reserveUSDC>b.reserveUSDC?-1:a.reserveUSDC<b.reserveUSDC?1:0).slice(0,6);
const v3Pools=[];
for (const fee of [100,500,3000,10000]) {
  const address = await call(v3.factory,'getPool',usdc,whype,fee);
  if (address===zeroAddress) continue;
  const liquidity=await call(address,'liquidity');
  const quotes=[];
  for (const dollars of [1,100,1000]) {
    const quote=await optional(async()=> (await rpc.simulateContract({ address:quoter,abi,functionName:'quoteExactInputSingle',
      args:[{ tokenIn:usdc,tokenOut:whype,amountIn:BigInt(dollars)*1000000n,fee,sqrtPriceLimitX96:0n }],blockNumber })).result);
    quotes.push({inputUSDC:dollars,whypeOut:quote?.[0]??null,ticksCrossed:quote?.[2]??null,quoteGas:quote?.[3]??null});
  }
  const baseline=quotes[0].whypeOut;
  const impactBps=quotes.slice(1).map(q=>baseline&&q.whypeOut!==null ?
    10000n-q.whypeOut*10000n/(baseline*BigInt(q.inputUSDC)) : null);
  v3Pools.push({address,fee,liquidity,quotes,impactBps});
}
const poolSamples = [];
for (const [venue,symbol] of [['Aero','WHYPE'],['Aero','kHYPE'],['RamsesX','MONTRA']]) {
  const address=kinlend.markets.find(m=>m.symbol===symbol)?.oracle.pool1;
  if (!address) continue;
  const values=await batch([[address,'token0'],[address,'token1'],[address,'liquidity'],[address,'fee'],[address,'observe',[1800,0]]]);
  const balances=values[0]&&values[1]?await batch([[values[0],'balanceOf',address],[values[1],'balanceOf',address]]):null;
  poolSamples.push({venue,address,tokens:values.slice(0,2),liquidity:values[2],fee:values[3],has30MinuteObservations:values[4]!==null,tokenBalances:balances});
}
const init=await optional(()=>rpc.getLogs({address:v4.poolManager,
  event:parseAbiItem('event Initialize(bytes32 indexed id,address indexed currency0,address indexed currency1,uint24 fee,int24 tickSpacing,address hooks,uint160 sqrtPriceX96,int24 tick)'),
  args:{currency0:[zeroAddress,usdc],currency1:[usdc,whype]},fromBlock:13700000n,toBlock:blockNumber,strict:true}));
const v4Pools=[];
if (init) for (const log of init.slice(0,50)) {
  const p=log.args;
  const liquidity=await optional(()=>call(lens,'getLiquidity',p.id));
  if (liquidity===0n && p.id!==nest.id) continue;
  v4Pools.push({...p,liquidity});
}
const nestCode=await optional(()=>rpc.getCode({address:getAddress(nest.hook),blockNumber}));
const swapTopics={
  v2:parseAbiItem('event Swap(address indexed sender,uint256 amount0In,uint256 amount1In,uint256 amount0Out,uint256 amount1Out,address indexed to)'),
  v3:parseAbiItem('event Swap(address indexed sender,address indexed recipient,int256 amount0,int256 amount1,uint160 sqrtPriceX96,uint128 liquidity,int24 tick)'),
};
const activityFrom=blockNumber-6000n;
for (const [candidates,event] of [[v2Candidates,swapTopics.v2],[v3Pools,swapTopics.v3]]) {
  for (const p of candidates.slice(0,4)) {
    const events=await optional(()=>rpc.getLogs({address:p.address,event,fromBlock:activityFrom,toBlock:blockNumber,strict:true}));
    p.swapEvents=events?.length??null;
  }
}
if ((await rpc.getBlock({blockNumber})).hash!==block.hash) throw Error('Block changed during collection');
const out={chainId:99901,block:blockNumber,timestamp:new Date(Number(block.timestamp)*1000).toISOString(),hash:block.hash,
  activityFrom,v2:{totalPairs:count,enumeratedPairs:pairs.filter(Boolean).length,candidates:v2Candidates}, v3:v3Pools, poolSamples,
  v4:{initializeAvailable:init!==null,pools:v4Pools}, nest:{...nest,hookBytes:nestCode?(nestCode.length-2)/2:null,
    canonicalManagerLiquidity:await optional(()=>call(lens,'getLiquidity',nest.id))},
  sources:['https://developers.uniswap.org/docs/protocols/v4/deployments','https://docs.marketlab.sh/providers-execution/nest',kinlend.source]};
const json=JSON.stringify(out,(_,value)=>typeof value==='bigint'?value.toString():value,2)+'\n';
if(process.argv.includes('--write-evidence')) await writeFile(new URL('../../deployments/dex-evidence.json',import.meta.url),json);
else console.log(json);
