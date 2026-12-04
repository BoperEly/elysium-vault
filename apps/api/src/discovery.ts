import { getAddress, keccak256, parseAbi, parseAbiItem, zeroAddress, type PublicClient, type Address } from 'viem';
import { classifyOpportunity, defaultDiscoveryPolicy, screenDirectLending, type DiscoveryPolicy, type Opportunity } from '../../../packages/shared/src/discovery';
import kinlend from '../../../deployments/kinlend-evidence.json';
import dependencyEvidence from '../../../deployments/kinlend-dependencies.json';
import dex from '../../../deployments/dex-evidence.json';
import protocols from '../../../deployments/protocols.json';

export const venues = ['Kinlend','Uniswap V2','Uniswap V3','Uniswap V4','Nest','RamsesX','Aero','Synthra','Quotient'] as const;
export type Venue = typeof venues[number];
export type Head = { number: bigint; hash: `0x${string}`; timestamp: bigint };

const usdc = getAddress('0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65');
const whype = getAddress('0xbA876237B0F021A6c6D852d6c26E107997cC5E81');
const khype = getAddress('0x248888D396A546A69A188f3Deb476964e581E9d0');
const stakingPool=dependencyEvidence.markets.find(market=>market.symbol==='kHYPE')?.oracle.pools?.[0];
const multicallAddress = getAddress('0xcA11bde05977b3631167028862bE2a173976CA11');
const quoter = getAddress('0x204faca1764b154221e35c0d20abb3c525710498');
const stateView = getAddress('0x27ed73ae0652fdcf71d6793412a7525f32be9dfe');
// Sourced from the protocol deployment docs and fingerprinted on Elysium block 14961073.
const synthra = {
  source: 'https://docs.synthra.org/docs/contract-addresses#elysium-mainnet-99901',
  factory: getAddress('0x6307fc239C7964942c1BfFE51930E55606619c74'),
  factoryHash: '0x3fc88048c11487e8039f701991b43abb0105debc526882e491b136b029cf0c5b',
  quoter: getAddress('0x9c179A7335B3fc841F59Aa6a62daf6d5c61b65D7'),
  quoterHash: '0x71d0e7fa477fde644185bf406596dd5903dda798897ef73906813b3cfb4c661f',
};
const quotient = {
  source: 'https://quotienthl.com/docs',
  manager: getAddress('0xce39f2fc6dd2923d814fa5fb2fdf53ac80bd3c9b'),
  managerHash: '0x6075e527dd11a937dc4d4d6f486de3d1d7392f2c7e25bd42b78621dff7e12c4f',
  hook: getAddress('0xa093ff06394cC4A3F8fe77f407963B333AF72888'),
  hookHash: '0x7f8d793275204f46c278e909c6bf9a8b2a33c3bd852b28d321c3bd7fd85a8a49',
  view: getAddress('0x8e928ae74a1cf26ef063d5772eb78af0cad76ecc'),
  viewHash: '0xc41aa751371beb6794c7a3aebd712397c13ce17dde979f9cd879b433310f45d2',
  id: '0xc38b79f541cf767a470519f16022491d49992ec2d5a9b0888831e0f37ec9e35d',
};
const v2Swap = parseAbiItem('event Swap(address indexed sender,uint256 amount0In,uint256 amount1In,uint256 amount0Out,uint256 amount1Out,address indexed to)');
const v3Swap = parseAbiItem('event Swap(address indexed sender,address indexed recipient,int256 amount0,int256 amount1,uint160 sqrtPriceX96,uint128 liquidity,int24 tick)');
const v4Swap = parseAbiItem('event Swap(bytes32 indexed id,address indexed sender,int128 amount0,int128 amount1,uint160 sqrtPriceX96,uint128 liquidity,int24 tick,uint24 fee)');
const accrualEvent = parseAbiItem('event AccrueInterest(bytes32 indexed id,uint256 prevBorrowRate,uint256 interest,uint256 feeShares)');
const liquidationEvent = parseAbiItem('event Liquidate(bytes32 indexed id,address indexed caller,address indexed borrower,uint256 repaidAssets,uint256 repaidShares,uint256 seizedAssets,uint256 badDebtAssets,uint256 badDebtShares)');
const createdEvent = parseAbiItem('event CreateMarket(bytes32 indexed id,(address loanToken,address collateralToken,address oracle,address irm,uint256 lltv) marketParams)');
const abi = parseAbi([
  'function market(bytes32) view returns (uint128 totalSupplyAssets,uint128 totalSupplyShares,uint128 totalBorrowAssets,uint128 totalBorrowShares,uint128 lastUpdate,uint128 fee)',
  'function owner() view returns(address)', 'function balanceOf(address) view returns(uint256)', 'function price() view returns(uint256)',
  'struct Params { address loanToken; address collateralToken; address oracle; address irm; uint256 lltv; }',
  'struct Market { uint128 totalSupplyAssets; uint128 totalSupplyShares; uint128 totalBorrowAssets; uint128 totalBorrowShares; uint128 lastUpdate; uint128 fee; }',
  'function borrowRateView(Params,Market) view returns(uint256)',
  'function getPair(address,address) view returns(address)', 'function getPool(address,address,uint24) view returns(address)',
  'function token0() view returns(address)', 'function token1() view returns(address)',
  'function getReserves() view returns(uint112,uint112,uint32)', 'function liquidity() view returns(uint128)', 'function observe(uint32[]) view returns(int56[],uint160[])',
  'function getLiquidity(bytes32) view returns(uint128)', 'function getSlot0(bytes32) view returns(uint160,int24,uint24,uint24)',
  'struct Quote { address tokenIn; address tokenOut; uint256 amountIn; uint24 fee; uint160 sqrtPriceLimitX96; }',
  'function quoteExactInputSingle(Quote) returns(uint256,uint160,uint32,uint256)',
]);
const address = (raw: string) => getAddress(raw.toLowerCase());
const hash = (raw: string) => raw as `0x${string}`;
const absolute = (n: bigint) => n < 0n ? -n : n;
const amount = (n: bigint) => n.toString();
const min = (a: bigint,b: bigint) => a<b?a:b;
const listing = (name: string) => {
  const record = protocols.find(p=>p.name===name);
  if (!record) throw Error('Missing verified venue '+name);
  return record;
};

export interface DiscoveryEnv {
  DISCOVERY_ALLOCATION_USDC?: string;
  DISCOVERY_WITHDRAWAL_BUFFER_BPS?: string;
  DISCOVERY_MAX_UTILIZATION_BPS?: string;
  DISCOVERY_MAX_SLIPPAGE_BPS?: string;
  DISCOVERY_HORIZON_DAYS?: string;
  DISCOVERY_EXECUTION_COST_MICRO_USDC?: string;
}

export function discoveryPolicy(env: DiscoveryEnv): DiscoveryPolicy {
  const read = (s: string | undefined, fallback:number, low:number, high:number) => {
    if (s===undefined) return fallback;
    if (!/^\d{1,9}$/.test(s) || Number(s)<low || Number(s)>high) throw Error('Invalid discovery policy configuration');
    return Number(s);
  };
  return {
    allocation: BigInt(read(env.DISCOVERY_ALLOCATION_USDC,100,1,1_000_000))*1_000_000n,
    withdrawalBufferBps: read(env.DISCOVERY_WITHDRAWAL_BUFFER_BPS,20_000,10_000,100_000),
    maxUtilizationBps: read(env.DISCOVERY_MAX_UTILIZATION_BPS,8_000,1,10_000),
    maxSlippageBps: read(env.DISCOVERY_MAX_SLIPPAGE_BPS,50,1,1000),
    horizonDays: read(env.DISCOVERY_HORIZON_DAYS,30,1,365),
    maximumAgeSeconds: defaultDiscoveryPolicy.maximumAgeSeconds,
    executionCost: env.DISCOVERY_EXECUTION_COST_MICRO_USDC===undefined ? null :
      BigInt(read(env.DISCOVERY_EXECUTION_COST_MICRO_USDC,0,0,100_000_000)),
  };
}

const row = (venue: Venue, market: string, contract: Address, source: string, head:Head):Opportunity => ({
  id: venue+'/'+market, venue, market, kind: venue==='Kinlend'?'lending':'liquidity', contract, source,
  chainId:99901, block:amount(head.number), blockHash:head.hash, timestamp:Number(head.timestamp),
  fromBlock:amount(head.number>1999n?head.number-1999n:0n),
  supplied:null, borrowed:null, withdrawable:null, utilizationBps:null, tokenBalances:null, activeLiquidity:null,
  swaps:null, volume:null, fill:null, sampledSupplyAprBps:null, accruedInterest:null, realizedBadDebt:null,
  oracleReadable:null, marketOraclePrice:null, independentPricing:false, securityReviewed:false, owner:null,
  liquidationRisk:venue==='Kinlend'?'Collateral impairment and liquidation capacity remain unreviewed.':'Market, inventory and unwind risk remain unreviewed.',
  gasPriceWei:null, unavailableReason:null,
});

async function optional<T>(read: () => Promise<T>): Promise<T | null> {
  try { return await read(); } catch { return null; }
}

export async function collectVenue(venue:Venue, rpc:PublicClient, head:Head, policy:DiscoveryPolicy):Promise<Opportunity[]> {
  const blockNumber=head.number;
  const range={fromBlock:blockNumber>1999n?blockNumber-1999n:0n,toBlock:blockNumber};
  const args={abi,blockNumber};
  const getCode = (target:Address)=>rpc.getCode({address:target,blockNumber});
  const verifiedRuntime = async (target:Address, expected?:string) => {
    const code=await getCode(target);
    if (!code || code==='0x' || (expected && keccak256(code)!==expected)) throw Error('Deployment runtime verification failed');
  };
  // Gas price is a current RPC quote. It is not a historical block fee or a round-trip budget.
  const gas = await optional(()=>rpc.getGasPrice());
  const gasPriceWei=gas===null?null:amount(gas);

  if (venue==='Kinlend') {
    const core=address(kinlend.core.address);
    await verifiedRuntime(core,kinlend.core.hash);
    const verifiedIrm=address(kinlend.core.irm.address);
    const [owner,cash,accruals,liquidations,created,modelCode] = await Promise.all([
      rpc.readContract({...args,address:core,functionName:'owner'}),
      rpc.readContract({...args,address:usdc,functionName:'balanceOf',args:[core]}),
      optional(()=>rpc.getLogs({...range,address:core,event:accrualEvent,strict:true})),
      optional(()=>rpc.getLogs({...range,address:core,event:liquidationEvent,strict:true})),
      optional(()=>rpc.getLogs({...range,address:core,event:createdEvent,strict:true})),
      optional(()=>getCode(verifiedIrm)),
    ]);
    const modelVerified=Boolean(modelCode&&keccak256(modelCode)===kinlend.core.irm.hash);
    // Batch the pinned markets. Newly observed IDs enter a research queue without trusting their oracles.
    const known=kinlend.markets.filter(x=>x.canonicalUSDC);
    const common=known.map(m=>({address:core,abi,functionName:'market' as const,args:[hash(m.id)] as const}));
    const states=await rpc.multicall({contracts:common,multicallAddress,blockNumber});
    const hasRate=(market:typeof known[number],state:NonNullable<typeof states[number]['result']>)=>
      modelVerified&&state[0]>0n&&address(market.params.irm)===verifiedIrm;
    const rates=await rpc.multicall({multicallAddress,blockNumber,contracts:known.flatMap((m,i)=>{
      const state=states[i]?.result;
      if (!state || !hasRate(m,state)) return [];
      return [{address:address(m.params.irm),abi,functionName:'borrowRateView' as const,args:[{
        loanToken:address(m.params.loanToken),collateralToken:address(m.params.collateralToken),oracle:address(m.params.oracle),irm:address(m.params.irm),lltv:BigInt(m.params.lltv),
      },{totalSupplyAssets:state[0],totalSupplyShares:state[1],totalBorrowAssets:state[2],totalBorrowShares:state[3],lastUpdate:state[4],fee:state[5]}] as const}];
    })});
    const oracles=await rpc.multicall({multicallAddress,blockNumber,contracts:known.map(m=>({address:address(m.params.oracle),abi,functionName:'price' as const}))});
    let rateIndex=0;
    const output:Opportunity[]=known.map((m,i)=>{
      const state=states[i]?.result;
      const item={...row(venue,(m.symbol??'Collateral')+'/USDC',core,kinlend.source,head),id:venue+'/'+m.id,owner,gasPriceWei};
      if (!state) return {...item,unavailableReason:'Market call failed.'};
      const [supplied,,borrowed,,,fee]=state;
      const cashBound=min(cash,supplied>borrowed?supplied-borrowed:0n);
      const rate=hasRate(m,state) ? rates[rateIndex++]?.result : null;
      const marketPrice=oracles[i]?.result;
      const wad=10n**18n;
      const apr=rate!=null&&fee<=wad ? rate*31536000n*borrowed*(wad-fee)*10000n/(supplied*wad*wad) : null;
      const borrowApr=rate!=null ? rate*31536000n*10000n/wad : null;
      return {...item,supplied:amount(supplied),borrowed:amount(borrowed),withdrawable:amount(cashBound),
        utilizationBps:supplied>0n?Number(borrowed*10000n/supplied):null,
        oracleReadable:marketPrice!==undefined && marketPrice>0n,marketOraclePrice:marketPrice?amount(marketPrice):null,
        sampledSupplyAprBps:apr!==null && apr<=BigInt(Number.MAX_SAFE_INTEGER)?Number(apr):null,
        sampledBorrowAprBps:borrowApr!==null&&borrowApr<=BigInt(Number.MAX_SAFE_INTEGER)?Number(borrowApr):null,
        marketFeeBps:fee<=wad?Number(fee*10000n/wad):null,
        accruedInterest:accruals===null?null:amount(accruals.filter(log=>log.args.id===m.id).reduce((s,l)=>s+l.args.interest,0n)),
        realizedBadDebt:liquidations===null?null:amount(liquidations.filter(log=>log.args.id===m.id).reduce((s,l)=>s+l.args.badDebtAssets,0n)),
      };
    });
    for (const market of (created??[]).slice(0,4)) {
      if (output.some(x=>x.id===venue+'/'+market.args.id)) continue;
      output.push({...row(venue,'New market',core,kinlend.source,head),id:venue+'/'+market.args.id,owner,gasPriceWei,
        unavailableReason:'New on-chain market. Loan asset, collateral, oracle and execution path require review.'});
    }
    return output;
  }

  if (venue==='Uniswap V2') {
    const p=listing(venue);
    const factory=address(p.addresses.factory!);
    await verifiedRuntime(factory,p.runtime?.factory?.keccak256);
    const pair=await rpc.readContract({...args,address:factory,functionName:'getPair',args:[usdc,whype]});
    if (pair===zeroAddress) throw Error('Canonical pair unavailable');
    await verifiedRuntime(pair);
    const [token0,reserves,logs]=await Promise.all([
      rpc.readContract({...args,address:pair,functionName:'token0'}),
      rpc.readContract({...args,address:pair,functionName:'getReserves'}),
      optional(()=>rpc.getLogs({...range,address:pair,event:v2Swap,strict:true})),
    ]);
    const usdcFirst=token0.toLowerCase()===usdc.toLowerCase();
    const stable=usdcFirst?reserves[0]:reserves[1];
    const wrapped=usdcFirst?reserves[1]:reserves[0];
    const input=policy.allocation;
    const output=input*997n*wrapped/(stable*1000n+input*997n);
    const slippageBps=stable>0n && wrapped>0n?Number(10000n-min(10000n,output*stable*10000n/(input*wrapped))):10000;
    return [{...row(venue,'USDC/WHYPE',pair,p.abiSource!,head),gasPriceWei,
      tokenBalances:[{token:usdc,amount:amount(stable)},{token:whype,amount:amount(wrapped)}],
      swaps:logs?.length??null,
      volume:logs?amount(logs.reduce((s,x)=>s+(usdcFirst?x.args.amount0In+x.args.amount0Out:x.args.amount1In+x.args.amount1Out),0n)):null,
      fill:{input:amount(input),output:amount(output),slippageBps,gasUnits:null}}];
  }

  if (venue==='Quotient') {
    await Promise.all([verifiedRuntime(quotient.manager,quotient.managerHash), verifiedRuntime(quotient.hook,quotient.hookHash),
      verifiedRuntime(quotient.view,quotient.viewHash)]);
    const [price] = await rpc.readContract({...args,address:quotient.view,functionName:'getSlot0',args:[hash(quotient.id)]});
    const item={...row(venue,'HYPE/USDC proprietary quotes',quotient.hook,quotient.source,head),id:venue+'/'+quotient.id,gasPriceWei};
    return [{...item, unavailableReason:price===0n?'Pool was not initialized at the sampled block.':
      'Pool initialization verified. Live maker inventory, quotes and owner redemption are unqualified.',
      liquidationRisk:'Pricing and execution depend on maker inventory and fresh quotes.'}];
  }

  if (venue==='Uniswap V4' || venue==='Nest') {
    const p=listing('Uniswap V4');
    const manager=address(p.addresses.poolManager!);
    const found=dex.v4.pools[0];
    const market=venue==='Nest'?{id:dex.nest.id,hook:dex.nest.hook,usdcFirst:true,source:'https://docs.marketlab.sh/providers-execution/nest'}:
      {id:found.id,hook:found.hooks,usdcFirst:false,source:p.abiSource!};
    await verifiedRuntime(manager,p.runtime?.poolManager?.keccak256);
    await verifiedRuntime(address(market.hook));
    const [liquidity,logs]=await Promise.all([
      rpc.readContract({...args,address:stateView,functionName:'getLiquidity',args:[hash(market.id)]}),
      optional(()=>rpc.getLogs({...range,address:manager,event:v4Swap,args:{id:hash(market.id)},strict:true})),
    ]);
    return [{...row(venue,venue==='Nest'?'USDC/WHYPE':'HYPE/USDC',manager,market.source,head),gasPriceWei,id:venue+'/'+market.id,
      swaps:logs?.length??null,volume:logs?amount(logs.reduce((s,x)=>s+absolute(market.usdcFirst?x.args.amount0:x.args.amount1),0n)):null,
      activeLiquidity:amount(liquidity),liquidationRisk:'Hook custody, execution and redemption paths require independent review.'}];
  }

  const v3=venue==='Uniswap V3' || venue==='Synthra';
  const source=venue==='Synthra'?synthra.source:listing(venue).abiSource!;
  let venueQuoter=quoter;
  let owner:Address|null=null;
  let candidates: {address:string;fee:number|null}[];
  if (venue==='Synthra') {
    await Promise.all([verifiedRuntime(synthra.factory,synthra.factoryHash),verifiedRuntime(synthra.quoter,synthra.quoterHash)]);
    const [pool, factoryOwner] = await Promise.all([
      rpc.readContract({...args,address:synthra.factory,functionName:'getPool',args:[usdc,whype,500]}),
      rpc.readContract({...args,address:synthra.factory,functionName:'owner'}),
    ]);
    if (pool===zeroAddress) return [{...row(venue,'USDC/WHYPE',synthra.factory,source,head),owner:factoryOwner,gasPriceWei,
      unavailableReason:'No 0.05% canonical pool was returned by the factory.'}];
    candidates=[{address:pool,fee:500}];
    owner=factoryOwner;
    venueQuoter=synthra.quoter;
  } else {
    candidates=v3?dex.v3.filter(p=>p.fee===500):dex.poolSamples.filter(p=>p.venue===venue);
  }
  return Promise.all(candidates.map(async p=>{
    const pool=address(p.address);
    const isStakingPool=stakingPool?.address===pool;
    await verifiedRuntime(pool,isStakingPool?stakingPool.hash:undefined);
    const [liquidity,token0,token1,window,logs]=await Promise.all([
      rpc.readContract({...args,address:pool,functionName:'liquidity'}),
      rpc.readContract({...args,address:pool,functionName:'token0'}),
      rpc.readContract({...args,address:pool,functionName:'token1'}),
      optional(()=>rpc.readContract({...args,address:pool,functionName:'observe',args:[[1800,0]]})),
      v3?optional(()=>rpc.getLogs({...range,address:pool,event:v3Swap,strict:true})):null,
    ]);
    const tokens=[token0,token1];
    const balances=await rpc.multicall({multicallAddress,blockNumber,contracts:tokens.map(token=>({address:token,abi,functionName:'balanceOf' as const,args:[pool] as const}))});
    const knownUsdc=tokens.some(t=>t.toLowerCase()===usdc.toLowerCase());
    const wrappedStakingPair=Boolean(isStakingPool&&tokens.includes(khype)&&tokens.includes(whype));
    let fill:Opportunity['fill']=null;
    if (v3 && p.fee!==null) {
      const fee=p.fee;
      const quote=(n:bigint)=>rpc.simulateContract({...args,address:venueQuoter,functionName:'quoteExactInputSingle',
        args:[{tokenIn:usdc,tokenOut:whype,amountIn:n,fee,sqrtPriceLimitX96:0n}]}).then(x=>x.result);
      const [small,requested]=await Promise.all([optional(()=>quote(1_000_000n)),optional(()=>quote(policy.allocation))]);
      if (small?.[0] && requested) {
        const ratio=requested[0]*10_000n*1_000_000n/(small[0]*policy.allocation);
        fill={input:amount(policy.allocation),output:amount(requested[0]),
          slippageBps:Number(10_000n-min(10_000n,ratio)),gasUnits:amount(requested[3])};
      }
    }
    return {...row(venue,knownUsdc?'USDC/WHYPE':wrappedStakingPair?'kHYPE/WHYPE':'Collateral/WHYPE',pool,source,head),id:venue+'/'+pool,gasPriceWei,owner,
      ...(wrappedStakingPair?{wrappedStakingExposure:{underlying:'WHYPE',receiptToken:'kHYPE',immediateRedemptionVerified:false} as const,
        liquidationRisk:'Secondary-market exposure. Token balances and TWAP do not establish immediate HYPE redemption or exit depth.'}:{}),
      activeLiquidity:amount(liquidity),oracleReadable:window!==null,swaps:logs?.length??null,
      volume:knownUsdc && logs?amount(logs.reduce((s,x)=>s+absolute(token0.toLowerCase()===usdc.toLowerCase()?x.args.amount0:x.args.amount1),0n)):null,
      tokenBalances:balances.every(x=>x.status==='success')?tokens.map((token,i)=>({token,amount:amount(balances[i].result!)})):null,fill};
  }));
}

export function scheduledVenue(time: number) {
  return venues[Math.floor(time / 60_000) % venues.length];
}

export function presentDiscovery(rows:Opportunity[], policy:DiscoveryPolicy, now:number) {
  return { evidenceSource:'elysium-rpc', chainId:99901, productionEnabled:false, expectedReturnUnit:'micro-USDC',
    policy:{...policy,allocation:amount(policy.allocation),executionCost:policy.executionCost?.toString()??null},
    venues:venues.map(venue=>{
      const evidence=rows.filter(row=>row.venue===venue && !row.unavailableReason);
      const fresh=evidence.some(row=>row.timestamp<=now && now-row.timestamp<=policy.maximumAgeSeconds);
      return {venue, status:fresh?'observed':evidence.length?'Stale':'Unavailable'};
    }),
    opportunities:rows.map(r=>({...r,...classifyOpportunity(r,policy,now),directLending:screenDirectLending(r,now,policy.maximumAgeSeconds)})) };
}
