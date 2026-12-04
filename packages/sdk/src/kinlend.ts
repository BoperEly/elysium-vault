import { decodeFunctionResult, encodeAbiParameters, encodeFunctionData, erc20Abi, getAddress, keccak256, maxUint128,
  parseAbi, parseAbiParameters, type Address, type Hex, type PublicClient } from 'viem';
import evidence from '../../../deployments/kinlend-evidence.json';

const normalize = (value: string) => getAddress(value.toLowerCase());
const core = normalize(evidence.core.address);
export const kinlendMarkets = evidence.markets.map(market => ({
  core, id: market.id as Hex, symbol: market.symbol, oracleHash: market.oracle.hash,
  params: { loanToken: normalize(market.params.loanToken), collateralToken: normalize(market.params.collateralToken),
    oracle: normalize(market.params.oracle), irm: normalize(market.params.irm), lltv: BigInt(market.params.lltv) },
}));
export const kinlend = knownMarket('0x116ec678199c1f2363801510f46e735bebc50567f8eff116d2ac9f41187cd98f');
const abi = parseAbi([
  'struct Params { address loanToken; address collateralToken; address oracle; address irm; uint256 lltv; }',
  'function accrueInterest(Params)',
  'function market(bytes32) view returns(uint128,uint128,uint128,uint128,uint128,uint128)',
  'function position(bytes32,address) view returns(uint256,uint128,uint128)',
  'function idToMarketParams(bytes32) view returns(address,address,address,address,uint256)',
  'function supply(Params,uint256,uint256,address,bytes) returns(uint256,uint256)',
  'function withdraw(Params,uint256,uint256,address,address) returns(uint256,uint256)',
  'function supplyCollateral(Params,uint256,address,bytes)',
  'function borrow(Params,uint256,uint256,address,address) returns(uint256,uint256)',
  'function repay(Params,uint256,uint256,address,bytes) returns(uint256,uint256)',
  'function withdrawCollateral(Params,uint256,address,address)',
]);
const oracleAbi = parseAbi(['function price() view returns(uint256)']);
const rateAbi = parseAbi([
  'struct Params { address loanToken; address collateralToken; address oracle; address irm; uint256 lltv; }',
  'struct Market { uint128 totalSupplyAssets; uint128 totalSupplyShares; uint128 totalBorrowAssets; uint128 totalBorrowShares; uint128 lastUpdate; uint128 fee; }',
  'function borrowRateView(Params,Market) view returns(uint256)',
]);
const multicallAbi = parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns((bool success,bytes returnData)[])']);
const multicall = '0xcA11bde05977b3631167028862bE2a173976CA11';
const usdcBeacon = '0x659f40efd07d70224b7ac61e4721f6f3e11b625e';
const usdcImplementation = '0xbD080eeF044a3E6226757487C5cef33568AfEfD6';
const whypeImplementation = '0xf098387f303b6bbfe9da7cb16f70639b76430542';
const beaconSlot = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const implementationSlot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const beaconAbi = parseAbi(['function implementation() view returns(address)']);
const runtime = {
  core: evidence.core.hash, irm: evidence.core.irm.hash,
  multicall: '0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891',
  loan: '0x487e3e7ba0f6ef76ccd39c373954f0edcdfe15c8817bdca4ef73f6df3963e694',
  collateral: '0x5706be52f64875fee65a2cec0d80e47a23d8793cbe85d214b48445e2d05f5353',
  beacon: '0xc56839de3666971ce2ca986d3b5b7e43baf1049b79e51d5180bad2ff542afc3c',
  usdcImplementation: '0xec38c2f07c2af086825cdfc7baa4d23d57fc0e802fca6b56073ecd8d87a56acd',
  whypeImplementation: '0x5c8bd8778c99ee1d97fcf871bc2888edc3300657713f7f4fe608e05ce8e7b01f',
};
const marketParameters = parseAbiParameters('address,address,address,address,uint256');
const oracleScale = 10n ** 36n;
const wad = 10n ** 18n;
const divUp = (value: bigint, divisor: bigint) => (value + divisor - 1n) / divisor;
const lesser = (a: bigint, b: bigint) => a < b ? a : b;

export function kinlendAnnualizedRates(rate:bigint|null, supply:bigint, debt:bigint, fee:bigint) {
  if (rate===null||supply<=0n||debt<0n||debt>supply||fee<0n||fee>wad) return null;
  const annual=rate*31_536_000n;
  return {borrowAprBps:annual*10_000n/wad,supplyAprBps:annual*debt*(wad-fee)*10_000n/(supply*wad*wad)};
}

export async function verifyKinlendCode(rpc: PublicClient, blockNumber: bigint, dependencies: readonly (readonly [Address,string])[]) {
  await Promise.all(dependencies.map(async ([address,hash]) => {
    const code = await rpc.getCode({address,blockNumber});
    if (!code || code === '0x' || keccak256(code) !== hash) throw Error('Kinlend dependency fingerprint changed.');
  }));
}

async function verifyTokenImplementations(rpc: PublicClient, blockNumber: bigint) {
  const {loanToken,collateralToken} = kinlend.params;
  const [beacon,whype,usdc,loanDecimals,collateralDecimals] = await Promise.all([
    rpc.getStorageAt({address:loanToken,slot:beaconSlot,blockNumber}),
    rpc.getStorageAt({address:collateralToken,slot:implementationSlot,blockNumber}),
    rpc.readContract({address:usdcBeacon,abi:beaconAbi,functionName:'implementation',blockNumber}),
    rpc.readContract({address:loanToken,abi:erc20Abi,functionName:'decimals',blockNumber}),
    rpc.readContract({address:collateralToken,abi:erc20Abi,functionName:'decimals',blockNumber}),
    verifyKinlendCode(rpc,blockNumber,[[usdcBeacon,runtime.beacon],[usdcImplementation,runtime.usdcImplementation],
      [whypeImplementation,runtime.whypeImplementation]]),
  ]);
  if (beacon?.slice(-40).toLowerCase()!==usdcBeacon.slice(2) || whype?.slice(-40).toLowerCase()!==whypeImplementation.slice(2) ||
    usdc.toLowerCase()!==usdcImplementation.toLowerCase() || loanDecimals!==6 || collateralDecimals!==18) {
    throw Error('Kinlend token implementation or denomination changed.');
  }
}

function knownMarket(id: Hex) {
  const market = kinlendMarkets.find(candidate => candidate.id === id);
  if (!market) throw Error('Unverified Kinlend market ID.');
  return market;
}

export async function readKinlendPosition(rpc: PublicClient, owner: Address, expectedChain: 99901 | 31337, marketId = kinlend.id,
  includePrice = true) {
  const {params,id,oracleHash} = knownMarket(marketId);
  if (!oracleHash || params.irm !== normalize(evidence.core.irm.address) || params.loanToken !== kinlend.params.loanToken) {
    throw Error('The Kinlend market dependencies are unsupported.');
  }
  const [chain, block] = await Promise.all([rpc.getChainId(), rpc.getBlock({ blockTag: 'latest', includeTransactions: false })]);
  if (chain !== expectedChain || block.number === null || !block.hash || (chain === 99901 && Math.abs(Date.now()/1000 - Number(block.timestamp)) > 120)) {
    throw Error('Kinlend chain or block freshness could not be verified.');
  }
  const at = {blockNumber: block.number};
  const [terms,collateralDecimals] = await Promise.all([
    rpc.readContract({address:core,abi,functionName:'idToMarketParams',args:[id],...at}),
    rpc.readContract({address:params.collateralToken,abi:erc20Abi,functionName:'decimals',...at}),
    verifyKinlendCode(rpc,block.number,[[core,runtime.core],[multicall,runtime.multicall],[params.irm,runtime.irm],
      ...(includePrice?[[params.oracle,oracleHash] as const]:[]),
      [params.loanToken,runtime.loan],...(id===kinlend.id?[[params.collateralToken,runtime.collateral] as const]:[])]),
  ]);
  if (keccak256(encodeAbiParameters(marketParameters,terms)) !== id || collateralDecimals>36) throw Error('Kinlend market identity mismatch.');

  const marketCall = {target:core,allowFailure:false,callData:encodeFunctionData({abi,functionName:'market',args:[id]})};
  const calls = [marketCall,
    {target:core,allowFailure:false,callData:encodeFunctionData({abi,functionName:'accrueInterest',args:[params]})},marketCall,
    {target:core,allowFailure:false,callData:encodeFunctionData({abi,functionName:'position',args:[id,owner]})},
    {target:params.loanToken,allowFailure:false,callData:encodeFunctionData({abi:erc20Abi,functionName:'balanceOf',args:[core]})},
    ...(includePrice?[{target:params.oracle,allowFailure:true,callData:encodeFunctionData({abi:oracleAbi,functionName:'price'})}]:[])];
  const result = await rpc.call({to:multicall,data:encodeFunctionData({abi:multicallAbi,functionName:'aggregate3',args:[calls]}),...at});
  if (!result.data) throw Error('Kinlend did not return a position.');
  const [before,,after,position,cash,oracle] = decodeFunctionResult({abi:multicallAbi,functionName:'aggregate3',data:result.data});
  const [grossSupply,grossShares,grossDebt,debtShares] = decodeFunctionResult({abi,functionName:'market',data:after.returnData});
  const [storedSupply,storedShares,storedDebt,storedDebtShares,lastUpdate,fee] = decodeFunctionResult({abi,functionName:'market',data:before.returnData});
  const [suppliedShares,borrowedShares,collateral] = decodeFunctionResult({abi,functionName:'position',data:position.returnData});
  const sharedCash = decodeFunctionResult({abi:erc20Abi,functionName:'balanceOf',data:cash.returnData});
  if (grossDebt > grossSupply || storedShares > grossShares || debtShares !== storedDebtShares ||
    suppliedShares > grossShares || borrowedShares > debtShares) throw Error('Kinlend returned inconsistent market accounting.');
  const availableLiquidity = lesser(grossSupply-grossDebt, sharedCash);
  const supplyValue = suppliedShares * (grossSupply+1n)/(grossShares+1_000_000n);
  const debt = divUp(borrowedShares * (grossDebt+1n),debtShares+1_000_000n);
  const debtBefore = divUp(borrowedShares * (storedDebt+1n),storedDebtShares+1_000_000n);
  const marketPrice = oracle?.success && oracle.returnData.length===66 ? decodeFunctionResult({abi:oracleAbi,functionName:'price',data:oracle.returnData}) : null;
  const collateralValue = marketPrice && marketPrice > 0n ? collateral * marketPrice / oracleScale : null;
  const liquidationDebt = collateralValue === null ? null : collateralValue * params.lltv / wad;
  const borrowCapacity = liquidationDebt === null ? null : lesser(availableLiquidity,liquidationDebt>debt?liquidationDebt-debt:0n);
  const minimumCollateral = debt===0n ? 0n : marketPrice && params.lltv>0n ? divUp(divUp(debt*wad,params.lltv)*oracleScale,marketPrice) : null;
  const withdrawableCollateral = minimumCollateral === null ? null : collateral>minimumCollateral?collateral-minimumCollateral:0n;
  const rate=includePrice&&grossSupply>0n ? await rpc.readContract({address:params.irm,abi:rateAbi,functionName:'borrowRateView',
    args:[params,{totalSupplyAssets:storedSupply,totalSupplyShares:storedShares,totalBorrowAssets:storedDebt,
      totalBorrowShares:storedDebtShares,lastUpdate,fee}],...at}).catch(()=>null) : null;
  return {owner, blockNumber:block.number, blockHash:block.hash, observedAt:block.timestamp, supplyValue, suppliedShares, borrowedShares, debt, collateral, collateralDecimals,
    grossSupply, grossShares, grossDebt, debtShares, sharedCash, rates:kinlendAnnualizedRates(rate,grossSupply,grossDebt,fee),
    availableLiquidity, debtAccrued:debt-debtBefore, supplyAccrued:supplyValue-suppliedShares*(storedSupply+1n)/(storedShares+1_000_000n),
    collateralValue, ltvBps:collateralValue ? divUp(debt*10_000n,collateralValue):null,
    liquidationDebt, borrowCapacity, withdrawableCollateral, liquidationEligible:liquidationDebt === null ? null : debt>liquidationDebt};
}

export const kinlendActions = {
  supply: 'Supply USDC', redeemPartial: 'Withdraw supplied USDC', redeem: 'Withdraw all supplied USDC',
  collateral: 'Add WHYPE collateral', borrow: 'Borrow USDC', repay: 'Repay part of USDC debt',
  repayAll: 'Repay all USDC debt', withdraw: 'Withdraw WHYPE collateral',
} as const;
export type KinlendAction = keyof typeof kinlendActions;

export const kinlendUsesFullPosition = (action: KinlendAction) => action === 'redeem' || action === 'repayAll';

export function checkKinlendDraft(marketId: Hex, chain: 99901 | 31337, action: KinlendAction, amount: bigint,
  position: Pick<Awaited<ReturnType<typeof readKinlendPosition>>,
    'availableLiquidity'|'supplyValue'|'suppliedShares'|'debt'|'collateral'|'borrowCapacity'|'withdrawableCollateral'>) {
  if (knownMarket(marketId).id!==kinlend.id) throw Error('This market is available for position reads only.');
  if (amount > maxUint128 || (kinlendUsesFullPosition(action) ? amount!==0n : amount<=0n) ||
    (action==='collateral' && amount+position.collateral>maxUint128)) throw Error('Enter an amount within the market limits.');
  if (((action==='borrow'||action==='redeemPartial') && amount>position.availableLiquidity) ||
    (action==='redeem' && position.supplyValue>position.availableLiquidity)) {
    throw Error('The market does not have sufficient available liquidity.');
  }
  if ((action==='repayAll' && position.debt===0n) || (action==='repay' && amount>=position.debt)) {
    throw Error(position.debt===0n?'There is no debt to repay.':'Use full repayment to clear the debt.');
  }
  if ((action==='redeem' && position.suppliedShares===0n) || (action==='redeemPartial' && amount>position.supplyValue) ||
    (action==='withdraw' && amount>position.collateral)) throw Error('The position has insufficient supplied assets or collateral.');
  if (action==='borrow' || (action==='withdraw'&&position.debt>0n)) {
    if (chain===99901) throw Error('Borrowing and leveraged collateral withdrawal require qualified independent pricing.');
    const limit=action==='borrow'?position.borrowCapacity:position.withdrawableCollateral;
    if (limit===null) throw Error('Market oracle is unavailable.');
    if (amount>limit) throw Error('The amount exceeds the position limit at the protocol price.');
  }
}

export async function prepareKinlend(rpc: PublicClient, account: Address, chain: 99901 | 31337, action: KinlendAction,
  amount: bigint, marketId = kinlend.id) {
  if (chain!==31337) throw Error('Use the operation-specific mainnet release engine.');
  const {params} = knownMarket(marketId);
  if (marketId!==kinlend.id) throw Error('This market is available for position reads only.');
  const position = await readKinlendPosition(rpc,account,chain,marketId);
  checkKinlendDraft(marketId,chain,action,amount,position);
  await verifyTokenImplementations(rpc,position.blockNumber);
  const settlementAmount = action==='repayAll' ? position.debt : action==='redeem' ? position.supplyValue : amount;
  const next = async (to:Address,data:Hex,label:string,approval?:bigint) => {
    const tx={account,to,data,value:0n};
    await rpc.call(tx);
    const gas=await rpc.estimateGas(tx);
    return {...tx, gas, label, approval, settlementAmount};
  };
  if (action==='supply' || action==='repay' || action==='repayAll' || action==='collateral') {
    const token = action==='collateral' ? params.collateralToken : params.loanToken;
    const required = settlementAmount;
    const at={address:token,abi:erc20Abi,blockNumber:position.blockNumber};
    const [allowance,balance]=await Promise.all([
      rpc.readContract({...at,functionName:'allowance',args:[account,core]}), rpc.readContract({...at,functionName:'balanceOf',args:[account]}),
    ]);
    if (balance<required) throw Error('Insufficient wallet balance.');
    if (allowance!==required) {
      const approval=allowance===0n ? required : 0n;
      return next(token,encodeFunctionData({abi:erc20Abi,functionName:'approve',args:[core,approval]}),approval===0n?'Reset existing allowance':'Approve exact amount',approval);
    }
  }
  return next(core,encodeKinlendSettlement(action, params, account, amount, position),kinlendActions[action]);
}

export function encodeKinlendSettlement(action: KinlendAction, params: typeof kinlend.params, account: Address,
  amount: bigint, position: {suppliedShares:bigint; borrowedShares:bigint}) {
  return {
    supply:()=>encodeFunctionData({abi,functionName:'supply',args:[params,amount,0n,account,'0x']}),
    redeemPartial:()=>encodeFunctionData({abi,functionName:'withdraw',args:[params,amount,0n,account,account]}),
    redeem:()=>encodeFunctionData({abi,functionName:'withdraw',args:[params,0n,position.suppliedShares,account,account]}),
    collateral:()=>encodeFunctionData({abi,functionName:'supplyCollateral',args:[params,amount,account,'0x']}),
    borrow:()=>encodeFunctionData({abi,functionName:'borrow',args:[params,amount,0n,account,account]}),
    repay:()=>encodeFunctionData({abi,functionName:'repay',args:[params,amount,0n,account,'0x']}),
    repayAll:()=>encodeFunctionData({abi,functionName:'repay',args:[params,0n,position.borrowedShares,account,'0x']}),
    withdraw:()=>encodeFunctionData({abi,functionName:'withdrawCollateral',args:[params,amount,account,account]}),
  }[action]();
}

export function verifyKinlendSettlement(action: KinlendAction, data: Hex|undefined, assets: bigint,
  position: {suppliedShares:bigint; borrowedShares:bigint}) {
  if (action==='collateral') return;
  if (!data) throw Error('Kinlend did not return the simulated settlement.');
  const functionName=action==='supply'?'supply':action==='redeem'||action==='redeemPartial'?'withdraw':'repay';
  const [actualAssets,shares]=decodeFunctionResult({abi,functionName,data});
  if (actualAssets!==assets || shares===0n || (action==='redeem'&&shares!==position.suppliedShares) ||
    (action==='repayAll'&&shares!==position.borrowedShares) || (action==='repay'&&shares>=position.borrowedShares)) {
    throw Error('The simulated settlement differs from the reviewed amount or shares.');
  }
}
