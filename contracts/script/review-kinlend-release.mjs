import { readFile } from 'node:fs/promises';
import { createPublicClient, encodeAbiParameters, formatUnits, getAddress, http, keccak256, parseAbi, parseAbiParameters, zeroAddress } from 'viem';

const evidence = JSON.parse(await readFile(new URL('../../deployments/kinlend-evidence.json', import.meta.url)));
const api = 'https://elysium-vault-api.boperely-elysium.workers.dev';
const urls = ['https://rpc.elysium.kinetiq.xyz', 'https://elysium.drpc.org', 'https://elysium-rpc.publicnode.com'];
const multicallAddress = '0xcA11bde05977b3631167028862bE2a173976CA11';
const multicallHash = '0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891';
const abi = parseAbi([
  'struct Params { address loanToken; address collateralToken; address oracle; address irm; uint256 lltv; }',
  'struct State { uint128 totalSupplyAssets; uint128 totalSupplyShares; uint128 totalBorrowAssets; uint128 totalBorrowShares; uint128 lastUpdate; uint128 fee; }',
  'function market(bytes32) view returns(uint128,uint128,uint128,uint128,uint128,uint128)',
  'function idToMarketParams(bytes32) view returns(address,address,address,address,uint256)',
  'function isIrmEnabled(address) view returns(bool)',
  'function isLltvEnabled(uint256) view returns(bool)',
  'function borrowRateView(Params,State) view returns(uint256)',
  'function price() view returns(uint256)',
  'function WINDOW() view returns(uint32)',
  'function POOL_1() view returns(address)',
  'function POOL_2() view returns(address)',
  'function HUB() view returns(address)',
  'function ASSET() view returns(address)',
  'function MAX_AGE() view returns(uint256)',
  'function OWNER() view returns(address)',
  'function pusher() view returns(address)',
  'function prices(address) view returns(uint128,uint64)',
  'function balanceOf(address) view returns(uint256)',
]);
const fields = ['loanToken','collateralToken','oracle','irm','lltv'];
const stateFields = ['totalSupplyAssets','totalSupplyShares','totalBorrowAssets','totalBorrowShares','lastUpdate','fee'];
const core = evidence.core.address;
const markets = evidence.markets.map(market => ({
  ...market, typed: {...market.params,lltv:BigInt(market.params.lltv)},
}));
const dynamic = (address,functionName,...args) => ({address:getAddress(address.toLowerCase()),abi,functionName,args});
const load = async path => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(api+path, {signal:AbortSignal.timeout(10_000)});
      if (response.ok) return await response.json();
    } catch (error) {
      if (attempt === 1) console.error(path,error.message);
    }
  }
  return null;
};
const discovery = Promise.all([load('/discovery'),load('/discovery/history?venue=Kinlend')]);

async function inspect(url) {
  const rpc = createPublicClient({transport:http(url,{timeout:12_000,retryCount:0})});
  const [chain,block] = await Promise.all([rpc.getChainId(),rpc.getBlock()]);
  if (chain!==99901 || !block.hash || block.number===null || Math.abs(Date.now()/1000-Number(block.timestamp))>120) throw Error('Invalid or stale chain');
  const blockNumber = block.number;
  const call = async contracts => (await rpc.multicall({contracts,blockNumber,multicallAddress,batchSize:65000}))
    .map(item=>item.status==='success'?item.result:null);
  const verifyCode = async (address,hash) => {
    const code = await rpc.getCode({address,blockNumber});
    return code && keccak256(code)===hash;
  };
  const [coreOk,batchOk,irmOk] = await Promise.all([
    verifyCode(core,evidence.core.hash),verifyCode(multicallAddress,multicallHash),verifyCode(evidence.core.irm.address,evidence.core.irm.hash),
  ]);
  if (!coreOk || !batchOk || !irmOk) throw Error('Core, Multicall or adaptive IRM fingerprint mismatch');
  const [cash,irmEnabled,...states] = await call([dynamic(markets[0].params.loanToken,'balanceOf',core),
    dynamic(core,'isIrmEnabled',evidence.core.irm.address),...markets.flatMap(market=>[
      dynamic(core,'market',market.id),dynamic(core,'idToMarketParams',market.id),dynamic(core,'isLltvEnabled',market.typed.lltv),
    ])]);
  if (cash===null || !irmEnabled) throw Error('Core balance or interest model unavailable');
  const details = markets.map((market,i)=>{
    const [state,params,lltvEnabled] = states.slice(i*3,i*3+3);
    if (!state || !params || !lltvEnabled || market.id!==keccak256(encodeAbiParameters(parseAbiParameters('address,address,address,address,uint256'),params)) ||
      params[2]===zeroAddress || params[3].toLowerCase()!==evidence.core.irm.address.toLowerCase() ||
      fields.some((field,index)=>String(params[index]).toLowerCase()!==String(market.typed[field]).toLowerCase())) throw Error(`Invalid ${market.symbol} terms`);
    return Object.fromEntries(stateFields.map((field,index)=>[field,state[index]]));
  });
  const [observations,...oracleMatches] = await Promise.all([
    call(markets.flatMap((market,i)=>[
      dynamic(market.params.oracle,'price'), dynamic(market.params.oracle,'WINDOW'), dynamic(market.params.oracle,'POOL_1'),
      dynamic(market.params.oracle,'POOL_2'), dynamic(market.params.irm,'borrowRateView',market.typed,details[i]),
      ...(!market.oracle.windowSeconds?['HUB','ASSET','MAX_AGE'].map(name=>dynamic(market.params.oracle,name)):[]),
    ])),
    ...markets.map(market=>verifyCode(market.params.oracle,market.oracle.hash)),
  ]);
  let offset = 0;
  const rows = await Promise.all(markets.map(async (market,i)=>{
      const {totalSupplyAssets:supply,totalBorrowAssets:debt} = details[i];
      const net = supply>debt?supply-debt:0n;
      const width = market.oracle.windowSeconds?5:8;
      const [price,window,pool1,pool2,rate,hub,asset,maxAge] = observations.slice(offset,offset+width);
      offset += width;
      let feed = null;
      if (hub && asset?.toLowerCase()===market.params.collateralToken.toLowerCase() && maxAge!==null) {
        const [owner,pusher,stored] = await call([dynamic(hub,'OWNER'),dynamic(hub,'pusher'),dynamic(hub,'prices',asset)]);
        feed = {hub,maxAge,owner,pusher,updateAgeSeconds:stored&&block.timestamp-stored[1]};
      }
      const past = evidence.history.markets.find(entry=>entry.id===market.id);
      return {symbol:market.symbol,id:market.id,collateral:market.params.collateralToken,oracle:market.params.oracle,irm:market.params.irm,
        lltv:formatUnits(market.typed.lltv,16),available:formatUnits(net<cash?net:cash,6),supply:formatUnits(supply,6),debt:formatUnits(debt,6),
        oracleCodeMatches:oracleMatches[i]===true, oraclePrice:oracleMatches[i]?price:null,twapSeconds:window,pool1,pool2,feed,
        annualizedBorrowRatePercent:rate===null?null:formatUnits(rate*31_536_000n,16),
        archivalLiquidity:formatUnits(BigInt(market.cashBoundAssets),6),recordsThrough:evidence.block,
        archivalLiquidations:past?.liquidations??null,archivalBadDebt:past?formatUnits(BigInt(past.badDebtAssets),6):null};
  }));
  if ((await rpc.getBlock({blockNumber})).hash!==block.hash) throw Error('Observation block changed');
  return {block:String(block.number),hash:block.hash,timestamp:new Date(Number(block.timestamp)*1000).toISOString(),rpc:url,coreCash:formatUnits(cash,6),markets:rows};
}

let current;
for (const url of urls) {
  try { current=await inspect(url); break; }
  catch (error) { console.error(url,error.shortMessage??error.message); }
}
if (!current) throw Error('No provider supplied a verified current market snapshot.');
const [live,history] = await discovery;
const samples = Array.isArray(history?.samples) ? history.samples : [];
for (const market of current.markets) {
  const entries = samples.flatMap(sample=>Array.isArray(sample.observations)?sample.observations
    .filter(row=>row.id==='Kinlend/'+market.id && row.chainId===99901 && row.block===sample.block && row.blockHash===sample.blockHash &&
      /^\d+$/.test(row.withdrawable??'')).map(row=>({value:BigInt(row.withdrawable),block:row.block})):[]);
  const amounts = entries.map(entry=>entry.value).sort((a,b)=>a<b?-1:a>b?1:0);
  market.d1 = {count:amounts.length,minimum:amounts.length?formatUnits(amounts[0],6):null,
    maximum:amounts.length?formatUnits(amounts.at(-1),6):null,blocks:[...new Set(entries.map(entry=>entry.block))]};
}
const opportunities = Array.isArray(live?.opportunities) ? live.opportunities : null;
console.log(JSON.stringify({...current,discovery:opportunities?.reduce((venues,row)=>{
  const venue=venues[row.venue]??={rows:0,independentPricing:0,securityReviewed:0};
  venue.rows++;
  venue.independentPricing+=Number(row.independentPricing===true);
  venue.securityReviewed+=Number(row.securityReviewed===true);
  return venues;
},{})??null,productionEnabled:live?.productionEnabled??null},(_,value)=>typeof value==='bigint'?String(value):value,2));
