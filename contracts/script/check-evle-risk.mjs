import { createPublicClient, erc20Abi, http, keccak256, parseAbi, zeroAddress } from 'viem';

const pools='0x1707327F626496A7b5b3872e7E4d2879Df7d7a9f';
const quoter='0x204FAca1764B154221e35c0d20aBb3c525710498';
const whype='0xbA876237B0F021A6c6D852d6c26E107997cC5E81';
const usdc='0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65';
const hypeFeed='0x5EfF25C1641A88A29a65D4730f090b06adB4B344';
const usdFeed='0x8020D819290278E51F79848EC641704d004AF472';
const mirror='0x11FFef5BA283cC80d85a680aB992EfE3cd82D04a';
const relay='0x6C141FB723fDE136D0686B14830Edc9508A2665f';
const mirrorHash='0xe440789f0ea5865f2f4ee47009cb7962c47b95457f243bfaa3786d994a63d26b';
const feedHash='0x3bfc31094c925e0d4abc77579b386cf7b50798d00a3e91ad4f4849c4b1d26994';
const multicallAddress='0xcA11bde05977b3631167028862bE2a173976CA11';
const multicallHash='0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891';
const abi=parseAbi([
  'function latestRoundData() view returns(uint80,int256,uint256,uint256,uint80)',
  'function decimals() view returns(uint8)',
  'function mirror() view returns(address)','function relay() view returns(address)',
  'function factory() view returns(address)',
  'function getPool(address,address,uint24) view returns(address)',
  'function observe(uint32[]) view returns(int56[],uint160[])',
  'struct Quote { address tokenIn; address tokenOut; uint256 amountIn; uint24 fee; uint160 sqrtPriceLimitX96; }',
  'function quoteExactInputSingle(Quote) returns(uint256,uint160,uint32,uint256)',
]);
const clients=['https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org'].map(url=>
  createPublicClient({transport:http(url,{timeout:12_000,retryCount:2,retryDelay:750})}));
const [left,right]=await Promise.all(clients.map(client=>client.getBlock()));
const blockNumber=left.number<right.number?left.number:right.number;
const at={blockNumber};
const jsonify=value=>JSON.stringify(value,(_,v)=>typeof v==='bigint'?String(v):v);
const optional=async read=>{try {return await read();} catch {return null;}};

async function sample(rpc) {
  const [chain,block]=await Promise.all([rpc.getChainId(),rpc.getBlock(at)]);
  if (chain!==99901||!block.hash||Math.abs(Date.now()/1000-Number(block.timestamp))>90) throw Error('Invalid Elysium observation.');
  const multicallCode=await rpc.getCode({address:multicallAddress,...at});
  if (!multicallCode||keccak256(multicallCode)!==multicallHash) throw Error('Multicall3 fingerprint changed.');
  const batch=contracts=>rpc.multicall({contracts,multicallAddress,allowFailure:false,...at});
  const read=(address,functionName,args)=>rpc.readContract({address,abi,functionName,args,...at});
  const feed=async address=>{
    const [code,[decimals,[round,price,,updatedAt,answeredIn],parent]]=await Promise.all([
      rpc.getCode({address,...at}),batch(['decimals','latestRoundData','mirror'].map(functionName=>({address,abi,functionName}))),
    ]);
    if (!code||keccak256(code)!==feedHash||decimals!==8||price<=0n||parent!==mirror||round!==0n||answeredIn!==0n||
      updatedAt===0n||updatedAt>block.timestamp) throw Error('Price mirror identity or round changed.');
    return {price,updatedAt,ageSeconds:block.timestamp-updatedAt};
  };
  const [hype,usd,factory,code,parentRelay]=await Promise.all([
    feed(hypeFeed),feed(usdFeed),read(quoter,'factory'),rpc.getCode({address:mirror,...at}),read(mirror,'relay'),
  ]);
  if (!code||keccak256(code)!==mirrorHash||parentRelay!==relay) throw Error('Unexpected price relay.');
  if (factory!==pools) throw Error('Uniswap quoter factory mismatch.');
  // Only for a read-only depth screen. The mirror may be stale, so this cannot authorize settlement.
  const collateralForCap=(262_500_000n*10n**12n*usd.price+hype.price-1n)/hype.price;
  const quotes=[];
  const fees=[100,500,3000,10000];
  const matches=await batch(fees.map(fee=>({address:pools,abi,functionName:'getPool',args:[whype,usdc,fee]})));
  for (const [index,pool] of matches.entries()) {
    const fee=fees[index];
    if (pool===zeroAddress) continue;
    const quote=amountIn=>optional(()=>rpc.simulateContract({address:quoter,abi,functionName:'quoteExactInputSingle',
      args:[{tokenIn:whype,tokenOut:usdc,amountIn,fee,sqrtPriceLimitX96:0n}],...at}).then(x=>x.result[0]));
    const [cash,twap,small,large]=await Promise.all([
      rpc.readContract({address:usdc,abi:erc20Abi,functionName:'balanceOf',args:[pool],...at}),
      optional(()=>read(pool,'observe',[[1800,0]])),quote(collateralForCap/250n),quote(collateralForCap),
    ]);
    const slip=large!==null&&small!==null&&small>0n?(large<small*250n?(small*250n-large)*10_000n/(small*250n):0n):null;
    quotes.push({fee,pool,usdcCash:cash,twap30m:twap!==null,smallQuoteUSDC:small,capQuoteUSDC:large,depthSlippageBps:slip});
  }
  if ((await rpc.getBlock(at)).hash!==block.hash) throw Error('Price and depth observation block changed.');
  return {blockNumber,blockHash:block.hash,
    mirror:{whypeAgeSeconds:hype.ageSeconds,usdcAgeSeconds:usd.ageSeconds,
      fresh:hype.ageSeconds<=300n&&usd.ageSeconds<=300n},
    collateralForCapWHYPE:collateralForCap,quotes};
}
const [a,b]=await Promise.all(clients.map(sample));
if (jsonify(a)!==jsonify(b)) throw Error('RPC providers disagree on price or liquidation depth evidence.');
console.log(jsonify(a));
