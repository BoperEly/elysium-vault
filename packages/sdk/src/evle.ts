import { encodeFunctionData, erc20Abi, isAddressEqual, keccak256, parseAbi, type Address, type Hex, type PublicClient } from 'viem';
import { mainnet } from '@elysium/config';

export type EvleRelease={address:Address;runtimeHash:Hex;blockNumber:bigint;primaryRiskHash?:Hex};
export type EvleAction='supply'|'withdraw'|'borrow'|'repay'|'addCollateral'|'removeCollateral';
export const evleLabels:Record<EvleAction,string>={
  supply:'Supply USDC',withdraw:'Withdraw USDC',borrow:'Borrow USDC',repay:'Repay USDC',
  addCollateral:'Add WHYPE collateral',removeCollateral:'Withdraw WHYPE collateral',
};
export const evleAbi=parseAbi([
  'function USDC() view returns(address)','function WHYPE() view returns(address)',
  'function riskSourceHash() view returns(bytes32)',
  'function supplyOpen() view returns(bool)','function borrowingOpen() view returns(bool)',
  'function availableCash() view returns(uint256)','function totalAssets() view returns(uint256)',
  'function realizedBadDebt() view returns(uint256)','function protocolRevenue() view returns(uint256)',
  'function viewDebt() view returns(uint256)','function debtOf(address) view returns(uint256)',
  'function positions(address) view returns(uint256,uint256,uint256)','function supplyShares(address) view returns(uint256)',
  'function rateBps(uint256,uint256) view returns(uint256)','function riskLimits(address) view returns(uint256,uint256,uint256)',
  'function previewSupply(uint256) view returns(uint256)','function previewWithdraw(uint256) view returns(uint256)',
  'function previewBorrowShares(uint256) view returns(uint256)',
  'function supply(uint256,uint256) returns(uint256)','function withdraw(uint256,uint256) returns(uint256)',
  'function borrow(uint256,uint256)','function repay(address,uint256) returns(uint256)',
  'function depositCollateral(uint256)','function withdrawCollateral(uint256)',
  'event Supplied(address indexed account,uint256 assets,uint256 shares)',
  'event Withdrawn(address indexed account,uint256 assets,uint256 shares)',
  'event Borrowed(address indexed account,uint256 assets,uint256 shares)',
  'event Repaid(address indexed account,address indexed payer,uint256 assets,uint256 interest)',
  'event CollateralChanged(address indexed account,uint256 amount,bool added)',
  'event Liquidated(address indexed account,address indexed liquidator,uint256 assets,uint256 collateral,uint256 loss)',
]);
const [usdc,whype]=mainnet.assets.map(asset=>asset.address);

export async function readEvle(rpc:PublicClient, release:EvleRelease, account:Address) {
  const [chain,block]=await Promise.all([rpc.getChainId(),rpc.getBlock()]);
  if (chain!==99901||!block.hash||block.number<release.blockNumber||Math.abs(Date.now()/1000-Number(block.timestamp))>90) {
    throw Error('EVLE chain or market block could not be verified.');
  }
  const at={blockNumber:block.number};
  const where={address:release.address,abi:evleAbi,...at};
  const [code,loan,collateralToken,supplyOpen,borrowingOpen,cash,assets,debt,position,supplyShares,owed,badDebt,revenue]=await Promise.all([
    rpc.getCode({address:release.address,...at}),rpc.readContract({...where,functionName:'USDC'}),rpc.readContract({...where,functionName:'WHYPE'}),
    rpc.readContract({...where,functionName:'supplyOpen'}),rpc.readContract({...where,functionName:'borrowingOpen'}),
    rpc.readContract({...where,functionName:'availableCash'}),rpc.readContract({...where,functionName:'totalAssets'}),
    rpc.readContract({...where,functionName:'viewDebt'}),rpc.readContract({...where,functionName:'positions',args:[account]}),
    rpc.readContract({...where,functionName:'supplyShares',args:[account]}),rpc.readContract({...where,functionName:'debtOf',args:[account]}),
    rpc.readContract({...where,functionName:'realizedBadDebt'}),rpc.readContract({...where,functionName:'protocolRevenue'}),
  ]);
  if (!code||keccak256(code)!==release.runtimeHash||!isAddressEqual(loan,usdc)||!isAddressEqual(collateralToken,whype)) {
    throw Error('EVLE deployment or asset identity changed.');
  }
  const [positionAssets,apr,risk,riskHash]=await Promise.all([
    rpc.readContract({...where,functionName:'previewWithdraw',args:[supplyShares]}),
    rpc.readContract({...where,functionName:'rateBps',args:[cash,debt]}),
    borrowingOpen?rpc.readContract({...where,functionName:'riskLimits',args:[account]}).catch(()=>null):null,
    rpc.readContract({...where,functionName:'riskSourceHash'}),
  ]);
  const supplyApr=assets===0n?null:apr*debt*9_000n/(assets*10_000n);
  return {blockNumber:block.number,blockHash:block.hash,supplyOpen,borrowingOpen,cash,assets,debt,badDebt,revenue,
    collateral:position[0],supplyShares,positionAssets,owed,apr,supplyApr,risk,riskHash};
}

export function canPrioritizeEvle(release:EvleRelease,state:Pick<Awaited<ReturnType<typeof readEvle>>,
  'supplyOpen'|'borrowingOpen'|'cash'|'debt'|'risk'|'riskHash'>) {
  const debtRoom=(state.cash+state.debt)*7_000n/10_000n-state.debt;
  return Boolean(release.primaryRiskHash&&release.primaryRiskHash===state.riskHash&&state.supplyOpen&&state.borrowingOpen&&
    state.risk&&state.risk[2]>=250_000_000n&&state.cash>=1_000_000n&&debtRoom>=1_000_000n&&state.debt<=249_000_000n);
}

export async function prepareEvle(rpc:PublicClient,release:EvleRelease,account:Address,action:EvleAction,amount:bigint) {
  if (amount<=0n) throw Error('Enter a positive amount.');
  const state=await readEvle(rpc,release,account);
  const where={address:release.address,abi:evleAbi,blockNumber:state.blockNumber};
  let to=release.address;
  let data:Hex;
  let label=evleLabels[action];
  if ((action==='borrow'||(action==='removeCollateral'&&state.owed>0n))&&(!state.borrowingOpen||!state.risk)) {
    throw Error('Verified collateral pricing or liquidation depth is unavailable.');
  }
  if (action==='supply'&&!state.supplyOpen) throw Error('Supply is paused.');
  if (action==='borrow'&&amount>state.risk![1]) throw Error('Amount exceeds the executable borrowing limit.');
  if (action==='removeCollateral'&&amount>state.collateral) throw Error('Amount exceeds the position collateral.');
  if (action==='repay'&&amount>state.owed) throw Error('Amount exceeds the current debt.');
  if (action==='withdraw'&&amount>state.supplyShares) throw Error('Amount exceeds your lender shares.');
  const token=action==='addCollateral'?whype:usdc;
  if (action==='supply'||action==='addCollateral'||action==='repay') {
    const at={address:token,abi:erc20Abi,blockTag:'pending'} as const;
    const [held,allowance]=await Promise.all([
      rpc.readContract({...at,functionName:'balanceOf',args:[account]}),
      rpc.readContract({...at,functionName:'allowance',args:[account,release.address]}),
    ]);
    if (held<amount) throw Error('Wallet balance is insufficient.');
    if (allowance!==amount) {
      const approval=allowance===0n?amount:0n;
      label=approval===0n?'Reset token allowance':'Approve exact token amount';
      to=token;
      data=encodeFunctionData({abi:erc20Abi,functionName:'approve',args:[release.address,approval]});
      return simulate();
    }
  }
  switch (action) {
    case 'supply': {
      const shares=await rpc.readContract({...where,functionName:'previewSupply',args:[amount]});
      data=encodeFunctionData({abi:evleAbi,functionName:'supply',args:[amount,shares]});
      break;
    }
    case 'withdraw': {
      const out=await rpc.readContract({...where,functionName:'previewWithdraw',args:[amount]});
      if (out>state.cash) throw Error('Available cash cannot cover this withdrawal.');
      data=encodeFunctionData({abi:evleAbi,functionName:'withdraw',args:[amount,out]});
      break;
    }
    case 'borrow': {
      const shares=await rpc.readContract({...where,functionName:'previewBorrowShares',args:[amount]});
      data=encodeFunctionData({abi:evleAbi,functionName:'borrow',args:[amount,shares]});
      break;
    }
    case 'repay':
      data=encodeFunctionData({abi:evleAbi,functionName:'repay',args:[account,amount]});
      break;
    case 'addCollateral':
      data=encodeFunctionData({abi:evleAbi,functionName:'depositCollateral',args:[amount]});
      break;
    case 'removeCollateral':
      data=encodeFunctionData({abi:evleAbi,functionName:'withdrawCollateral',args:[amount]});
  }
  return simulate();

  async function simulate() {
    const tx={account,to,data,value:0n};
    const result=await rpc.call({...tx,blockTag:'pending'});
    if (to!==release.address&&(!result.data||BigInt(result.data)!==1n)) throw Error('Token did not accept the allowance change.');
    const gas=await rpc.estimateGas({...tx,blockTag:'pending'});
    if ((await rpc.getBlock({blockNumber:state.blockNumber})).hash!==state.blockHash) throw Error('EVLE quote block changed.');
    return {...tx,gas,label,action,amount,expires:Date.now()+30_000};
  }
}
