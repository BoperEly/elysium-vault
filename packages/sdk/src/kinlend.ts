import { decodeFunctionResult, encodeAbiParameters, encodeFunctionData, erc20Abi, getAddress, keccak256, maxUint256,
  parseAbi, parseAbiParameters, type Address, type Hex, type PublicClient } from 'viem';
import evidence from '../../../deployments/kinlend-evidence.json';

const reviewed = evidence.markets.find(market => market.symbol === 'WHYPE')!;
const normalize = (value: string) => getAddress(value.toLowerCase());
export const kinlend = {
  core: normalize(evidence.core.address), id: reviewed.id as Hex,
  params: { loanToken: normalize(reviewed.params.loanToken), collateralToken: normalize(reviewed.params.collateralToken),
    oracle: normalize(reviewed.params.oracle), irm: normalize(reviewed.params.irm), lltv: BigInt(reviewed.params.lltv) },
};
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
const multicallAbi = parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns((bool success,bytes returnData)[])']);
const multicall = '0xcA11bde05977b3631167028862bE2a173976CA11';
const usdcBeacon = '0x659f40efd07d70224b7ac61e4721f6f3e11b625e';
const usdcImplementation = '0xbD080eeF044a3E6226757487C5cef33568AfEfD6';
const whypeImplementation = '0xf098387f303b6bbfe9da7cb16f70639b76430542';
const beaconSlot = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const implementationSlot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const beaconAbi = parseAbi(['function implementation() view returns(address)']);
const runtime = {
  core: evidence.core.hash, irm: evidence.core.irm.hash, oracle: reviewed.oracle.hash,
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

async function verifyCode(rpc: PublicClient, blockNumber: bigint, dependencies: readonly (readonly [Address,string])[]) {
  await Promise.all(dependencies.map(async ([address,hash]) => {
    const code = await rpc.getCode({address,blockNumber});
    if (!code || keccak256(code) !== hash) throw Error('Kinlend dependency fingerprint changed.');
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
    verifyCode(rpc,blockNumber,[[usdcBeacon,runtime.beacon],[usdcImplementation,runtime.usdcImplementation],
      [whypeImplementation,runtime.whypeImplementation]]),
  ]);
  if (beacon?.slice(-40).toLowerCase()!==usdcBeacon.slice(2) || whype?.slice(-40).toLowerCase()!==whypeImplementation.slice(2) ||
    usdc.toLowerCase()!==usdcImplementation.toLowerCase() || loanDecimals!==6 || collateralDecimals!==18) {
    throw Error('Kinlend token implementation or denomination changed.');
  }
}

export async function readKinlendPosition(rpc: PublicClient, owner: Address, expectedChain: 99901 | 31337) {
  const [chain, block] = await Promise.all([rpc.getChainId(), rpc.getBlock({ blockTag: 'latest', includeTransactions: false })]);
  if (chain !== expectedChain || block.number === null || (chain === 99901 && Math.abs(Date.now()/1000 - Number(block.timestamp)) > 120)) {
    throw Error('Kinlend chain or block freshness could not be verified.');
  }
  const at = {blockNumber: block.number};
  const {params,core,id} = kinlend;
  const [terms] = await Promise.all([
    rpc.readContract({address:core,abi,functionName:'idToMarketParams',args:[id],...at}),
    verifyCode(rpc,block.number,[[core,runtime.core],[multicall,runtime.multicall],[params.irm,runtime.irm],[params.oracle,runtime.oracle],
      [params.loanToken,runtime.loan],[params.collateralToken,runtime.collateral]]),
  ]);
  if (keccak256(encodeAbiParameters(marketParameters,terms)) !== id) throw Error('Kinlend market identity mismatch.');

  const marketCall = {target:core,allowFailure:false,callData:encodeFunctionData({abi,functionName:'market',args:[id]})};
  const calls = [marketCall,
    {target:core,allowFailure:false,callData:encodeFunctionData({abi,functionName:'accrueInterest',args:[params]})},marketCall,
    {target:core,allowFailure:false,callData:encodeFunctionData({abi,functionName:'position',args:[id,owner]})},
    {target:params.oracle,allowFailure:true,callData:encodeFunctionData({abi:oracleAbi,functionName:'price'})},
    {target:params.loanToken,allowFailure:false,callData:encodeFunctionData({abi:erc20Abi,functionName:'balanceOf',args:[core]})}];
  const result = await rpc.call({to:multicall,data:encodeFunctionData({abi:multicallAbi,functionName:'aggregate3',args:[calls]}),...at});
  if (!result.data) throw Error('Kinlend did not return a position.');
  const [before,,after,position,oracle,cash] = decodeFunctionResult({abi:multicallAbi,functionName:'aggregate3',data:result.data});
  const [grossSupply,grossShares,grossDebt,debtShares] = decodeFunctionResult({abi,functionName:'market',data:after.returnData});
  const [storedSupply,storedShares,storedDebt,storedDebtShares] = decodeFunctionResult({abi,functionName:'market',data:before.returnData});
  const [suppliedShares,borrowedShares,collateral] = decodeFunctionResult({abi,functionName:'position',data:position.returnData});
  const availableLiquidity = lesser(grossSupply > grossDebt ? grossSupply - grossDebt : 0n,
    decodeFunctionResult({abi:erc20Abi,functionName:'balanceOf',data:cash.returnData}));
  const supplyValue = suppliedShares * (grossSupply+1n)/(grossShares+1_000_000n);
  const debt = divUp(borrowedShares * (grossDebt+1n),debtShares+1_000_000n);
  const debtBefore = divUp(borrowedShares * (storedDebt+1n),storedDebtShares+1_000_000n);
  const marketPrice = oracle.success && oracle.returnData.length===66 ? decodeFunctionResult({abi:oracleAbi,functionName:'price',data:oracle.returnData}) : null;
  const collateralValue = marketPrice && marketPrice > 0n ? collateral * marketPrice / oracleScale : null;
  const liquidationDebt = collateralValue === null ? null : collateralValue * params.lltv / wad;
  return {owner, blockNumber:block.number, observedAt:block.timestamp, supplyValue, suppliedShares, borrowedShares, debt, collateral,
    availableLiquidity, debtAccrued:debt-debtBefore, supplyAccrued:supplyValue-suppliedShares*(storedSupply+1n)/(storedShares+1_000_000n),
    collateralValue, ltvBps:collateralValue ? divUp(debt*10_000n,collateralValue):null,
    liquidationDebt, liquidationEligible:liquidationDebt === null ? null : debt>liquidationDebt};
}

export const kinlendActions = {
  supply: 'Supply USDC', redeem: 'Redeem all supplied USDC', collateral: 'Supply WHYPE collateral',
  borrow: 'Borrow USDC', repay: 'Repay USDC', withdraw: 'Withdraw WHYPE collateral',
} as const;
export type KinlendAction = keyof typeof kinlendActions;

export async function prepareKinlend(rpc: PublicClient, account: Address, chain: 99901 | 31337, action: KinlendAction, amount: bigint) {
  const position = await readKinlendPosition(rpc,account,chain);
  const {params,core} = kinlend;
  if (amount > maxUint256 || (action!=='redeem' && amount<=0n)) throw Error('Enter a valid positive amount.');
  if ((action==='borrow' && amount>position.availableLiquidity) || (action==='redeem' && position.supplyValue>position.availableLiquidity)) {
    throw Error('The market does not have sufficient available liquidity.');
  }
  if ((action==='redeem' && position.suppliedShares===0n) || (action==='repay' && amount>position.debt) ||
    (action==='withdraw' && amount>position.collateral)) throw Error('The position has insufficient shares or collateral.');
  if (action==='borrow' || (action==='withdraw'&&position.debt>0n)) {
    if (chain===99901) throw Error('Borrowing and leveraged collateral withdrawal require qualified independent pricing.');
    if (position.liquidationDebt===null) throw Error('Market oracle is unavailable.');
  }
  await verifyTokenImplementations(rpc,position.blockNumber);
  const next = async (to:Address,data:Hex,label:string,approval?:bigint) => {
    const tx={account,to,data,value:0n};
    const gas=await rpc.estimateGas(tx);
    return {...tx, gas, label, approval};
  };
  if (action==='supply' || action==='repay' || action==='collateral') {
    const token = action==='collateral' ? params.collateralToken : params.loanToken;
    const required = amount;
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
  const data={
    supply:()=>encodeFunctionData({abi,functionName:'supply',args:[params,amount,0n,account,'0x']}),
    redeem:()=>encodeFunctionData({abi,functionName:'withdraw',args:[params,0n,position.suppliedShares,account,account]}),
    collateral:()=>encodeFunctionData({abi,functionName:'supplyCollateral',args:[params,amount,account,'0x']}),
    borrow:()=>encodeFunctionData({abi,functionName:'borrow',args:[params,amount,0n,account,account]}),
    repay:()=>encodeFunctionData({abi,functionName:'repay',args:[params,amount,0n,account,'0x']}),
    withdraw:()=>encodeFunctionData({abi,functionName:'withdrawCollateral',args:[params,amount,account,account]}),
  }[action]();
  return next(core,data,kinlendActions[action]);
}
