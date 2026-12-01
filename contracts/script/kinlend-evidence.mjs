import { writeFile } from 'node:fs/promises';
import { createPublicClient, encodeAbiParameters, getAddress, http, keccak256, parseAbi, parseAbiItem, zeroAddress } from 'viem';

const revision = 'bd6148907fd6d1f2b96e8978c2e98e3061046dc6';
const source = `https://github.com/kinlendfi/kinlend/blob/${revision}/contracts/deployments/99901.json`;
const artifact = await fetch(`https://raw.githubusercontent.com/kinlendfi/kinlend/${revision}/contracts/deployments/99901.json`, { signal: AbortSignal.timeout(15000) });
if (!artifact.ok) throw Error('Kinlend deployment record unavailable');
const deployed = await artifact.json();
const rpc = createPublicClient({ transport: http(process.env.ELYSIUM_READ_RPC || 'https://rpc.elysium.kinetiq.xyz', { timeout: 15000, retryCount: 1 }) });
const chainId = await rpc.getChainId();
if (chainId !== 99901) throw Error('Unexpected Elysium chain');
const block = await rpc.getBlock(process.env.EVIDENCE_BLOCK ? {blockNumber:BigInt(process.env.EVIDENCE_BLOCK)} : {});
if (!block.number || !block.hash) throw Error('Invalid block');
const blockNumber = block.number;
const morpho = getAddress(deployed.morpho);
const canonicalUSDC = '0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65';
const abi = parseAbi([
  'struct Params { address loanToken; address collateralToken; address oracle; address irm; uint256 lltv; }',
  'struct Market { uint128 totalSupplyAssets; uint128 totalSupplyShares; uint128 totalBorrowAssets; uint128 totalBorrowShares; uint128 lastUpdate; uint128 fee; }',
  'function idToMarketParams(bytes32) view returns (address loanToken,address collateralToken,address oracle,address irm,uint256 lltv)',
  'function market(bytes32) view returns (uint128 totalSupplyAssets,uint128 totalSupplyShares,uint128 totalBorrowAssets,uint128 totalBorrowShares,uint128 lastUpdate,uint128 fee)',
  'function borrowRateView(Params,Market) view returns (uint256)',
  'function owner() view returns (address)', 'function feeRecipient() view returns (address)', 'function curator() view returns (address)',
  'function guardian() view returns (address)', 'function timelock() view returns (uint256)', 'function asset() view returns (address)',
  'function totalAssets() view returns (uint256)', 'function balanceOf(address) view returns (uint256)',
  'function symbol() view returns (string)', 'function decimals() view returns (uint8)', 'function price() view returns (uint256)',
  'function WINDOW() view returns (uint32)', 'function POOL_1() view returns (address)', 'function POOL_2() view returns (address)',
  'function isIrmEnabled(address) view returns (bool)',
]);
const call = (address, functionName, ...args) => rpc.readContract({ address, abi, functionName, args, blockNumber });
const optional = async (...args) => { try { return await call(...args); } catch { return null; } };
const code = async address => {
  const bytes = await rpc.getCode({ address, blockNumber });
  if (!bytes || bytes === '0x') throw Error('Missing code at ' + address);
  return { address, bytes: (bytes.length-2)/2, hash: keccak256(bytes) };
};
const slots = ['0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc','0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103','0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50'];
const metadata = async address => ({
  ...await code(address),
  eip1967: await Promise.all(slots.map(slot => rpc.getStorageAt({ address, slot, blockNumber }))),
});
const core = { ...await metadata(morpho), owner: await call(morpho,'owner'), feeRecipient: await call(morpho,'feeRecipient'),
  cashUSDC: await call(canonicalUSDC,'balanceOf',morpho), irm: await metadata(getAddress(deployed.irm)),
  irmEnabled: await call(morpho,'isIrmEnabled',getAddress(deployed.irm)) };
const ownerCode = await rpc.getCode({address:core.owner,blockNumber});
core.ownerRuntimeBytes = ownerCode ? (ownerCode.length-2)/2 : 0;
const logs = await rpc.getLogs({ address:morpho,
  event:parseAbiItem('event CreateMarket(bytes32 indexed id,(address loanToken,address collateralToken,address oracle,address irm,uint256 lltv) marketParams)'),
  fromBlock:BigInt(deployed.startBlock),toBlock:blockNumber,strict:true });
const marketFields = ['totalSupplyAssets','totalSupplyShares','totalBorrowAssets','totalBorrowShares','lastUpdate','fee'];
const paramsFields = ['loanToken','collateralToken','oracle','irm','lltv'];
const markets = [];
for (const entry of logs) {
  const id = entry.args.id;
  const values = await call(morpho,'idToMarketParams',id);
  const params = Object.fromEntries(paramsFields.map((field,index) => [field,values[index]]));
  if (id !== keccak256(encodeAbiParameters([{type:'tuple',components:[
    {name:'loanToken',type:'address'},{name:'collateralToken',type:'address'},{name:'oracle',type:'address'},
    {name:'irm',type:'address'},{name:'lltv',type:'uint256'}]}],[params]))) throw Error('Market ID mismatch');
  const decoded = await call(morpho,'market',id);
  const state = Object.fromEntries(marketFields.map((field,index) => [field,decoded[index]]));
  const supply = state.totalSupplyAssets, borrowed = state.totalBorrowAssets;
  const net = supply > borrowed ? supply - borrowed : 0n;
  const sameAsset = params.loanToken.toLowerCase() === canonicalUSDC.toLowerCase();
  const rate = params.irm === zeroAddress ? 0n : await optional(params.irm,'borrowRateView',params,state);
  const oracleReturns = params.oracle === zeroAddress ? [null,null,null,null] : await Promise.all(
    ['price','WINDOW','POOL_1','POOL_2'].map(name => optional(params.oracle,name)));
  const price = oracleReturns[0];
  const symbol = await optional(params.collateralToken,'symbol');
  const wad = 10n**18n;
  markets.push({ id, createdBlock:entry.blockNumber, creationTx: entry.transactionHash, symbol, canonicalUSDC:sameAsset, params, state,
    availableAccountingAssets:net, cashBoundAssets:sameAsset ? (net < core.cashUSDC ? net : core.cashUSDC) : null,
    utilizationBps:supply ? borrowed*10000n/supply : null, borrowRatePerSecondWad:rate,
    currentSimpleSupplyAprBps:supply && rate !== null ? rate*31536000n*borrowed*(wad-state.fee)*10000n/(supply*wad*wad) : null,
    oracle:{ ...(params.oracle === zeroAddress ? {} : await code(params.oracle)), price, windowSeconds:oracleReturns[1],pool1:oracleReturns[2],pool2:oracleReturns[3] }});
}
const vaults = [];
for (const address of [deployed.vault,deployed.vaultFrontier]) vaults.push({ ...await metadata(getAddress(address)),
  ...(Object.fromEntries(await Promise.all(['owner','curator','guardian','timelock','asset','totalAssets'].map(async f => [f, await optional(address,f)])))) });
const from = blockNumber - 20000n;
const interestEvent = parseAbiItem('event AccrueInterest(bytes32 indexed id,uint256 prevBorrowRate,uint256 interest,uint256 feeShares)');
const liquidationEvent = parseAbiItem('event Liquidate(bytes32 indexed id,address indexed caller,address indexed borrower,uint256 repaidAssets,uint256 repaidShares,uint256 seizedAssets,uint256 badDebtAssets,uint256 badDebtShares)');
async function allEvents(event) {
  const events = [];
  for (let start = BigInt(deployed.startBlock); start <= blockNumber; start += 1000000n) {
    const end = start + 999999n < blockNumber ? start + 999999n : blockNumber;
    events.push(...await rpc.getLogs({address:morpho,event,fromBlock:start,toBlock:end,strict:true}));
  }
  return events;
}
const allAccruals = await allEvents(interestEvent);
const allLiquidations = await allEvents(liquidationEvent);
const accrued = allAccruals.filter(x=>x.blockNumber>=from);
const liquidations = allLiquidations.filter(x=>x.blockNumber>=from);
const liveBlock = await rpc.getBlock({blockNumber});
if (liveBlock.hash !== block.hash) throw Error('Block changed during collection');
const result = { chainId, source, block:blockNumber, hash:block.hash, timestamp:new Date(Number(block.timestamp)*1000).toISOString(),
  core, vaults, markets, recent:{from, accrued:accrued.length, liquidations:liquidations.length, realizedByMarket:markets.map(m => ({
    id:m.id, accruedBorrowInterest:accrued.filter(a=>a.args.id===m.id).reduce((sum,a)=>sum+a.args.interest,0n),
    realizedBadDebt:liquidations.filter(a=>a.args.id===m.id).reduce((sum,a)=>sum+a.args.badDebtAssets,0n) })) },
  history:{from:BigInt(deployed.startBlock),liquidations:allLiquidations.length,accruals:allAccruals.length,
    badDebtAssets:allLiquidations.reduce((sum,x)=>sum+x.args.badDebtAssets,0n),
    markets:markets.map(m=>({id:m.id,
      interest:allAccruals.filter(x=>x.args.id===m.id).reduce((sum,x)=>sum+x.args.interest,0n),
      liquidations:allLiquidations.filter(x=>x.args.id===m.id).length,
      badDebtAssets:allLiquidations.filter(x=>x.args.id===m.id).reduce((sum,x)=>sum+x.args.badDebtAssets,0n)}))},
  decision:'disabled', reason:'Independent collateral pricing, execution and liquidation resilience, and exact deployed-source review have not been established.' };
const json = JSON.stringify(result, (_, value) => typeof value === 'bigint' ? value.toString() : value,2)+'\n';
if (process.argv.includes('--write-evidence')) await writeFile(new URL('../../deployments/kinlend-evidence.json',import.meta.url),json);
else console.log(json);
