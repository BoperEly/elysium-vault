import { encodeFunctionData, erc20Abi, getAddress, isAddressEqual, keccak256, maxUint128, parseAbi,
  parseEventLogs, toHex, zeroAddress, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import dependencies from '../../../deployments/kinlend-dependencies.json';
import approvals from '../../../deployments/kinlend-operation-approvals.json';
import { encodeKinlendSettlement, kinlend, kinlendMarkets, kinlendUsesFullPosition, readKinlendPosition,
  verifyKinlendCode, verifyKinlendSettlement, type KinlendAction } from './kinlend';

export const kinlendOperations = {
  supply: 'Supply',
  redeemPartial: 'Withdraw part of supply',
  redeem: 'Withdraw all supplied shares',
  collateral: 'Add collateral',
  repay: 'Repay part of debt',
  repayAll: 'Repay all quoted debt shares',
  withdrawDebtFree: 'Withdraw collateral with no debt',
  borrow: 'Borrow',
  withdrawLeveraged: 'Withdraw collateral with debt',
} as const;
export type KinlendOperation = keyof typeof kinlendOperations;
type Approval = {
  marketId: Hex; operation: KinlendOperation; dependencyDigest: Hex; independentReview: Hex; ownerApproval: Hex;
  amountCap: string; gasCap: string; expiresAt: number; stressedUtilizationBps?: number;
};
type TokenPin = { address: string; decimals: number; hash: string; implementation?: string;
  implementationHash?: string; beacon?: string; beaconHash?: string };
type Position = Awaited<ReturnType<typeof readKinlendPosition>>;
type DraftRequest = { marketId: Hex; operation: KinlendOperation; account: Address; amount: bigint };
type Draft = Readonly<DraftRequest & {
  to: Address; data: Hex; value: bigint; gas: bigint; settlementAmount: bigint;
  approval?: bigint; asset: Address; blockNumber: bigint; blockHash: Hex; expiresAt: number; approvalDigest: Hex;
}>;
const dependencyDigest = keccak256(toHex(JSON.stringify(dependencies)));
const quoteLifetime = 25;
const chainId = 99901;
const beaconSlot = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const implementationSlot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const beaconAbi = parseAbi(['function implementation() view returns(address)']);
const nowSeconds = () => Math.floor(Date.now() / 1000);
const min = (a: bigint, b: bigint) => a < b ? a : b;
const nonnegative = (a: bigint) => a > 0n ? a : 0n;
const exactAddress = (actual: string | null | undefined, expected: string) => actual?.toLowerCase() === expected.toLowerCase();
const addressAt = (word: Hex | undefined) => '0x' + (word ?? '0x').slice(2).padStart(64, '0').slice(-40);
const hash = (value: string) => /^0x[0-9a-f]{64}$/.test(value) && BigInt(value) !== 0n;
const atomicUnits = (value: string) => /^[1-9]\d{0,38}$/.test(value) && BigInt(value) <= maxUint128;
const approvalRows=approvals as readonly Approval[];
export const hasKinlendMainnetRelease = approvalRows.length > 0;

export function getKinlendRelease(marketId: Hex, operation: KinlendOperation) {
  if (!kinlendMarkets.some(market=>market.id===marketId)) return {reason:'Market identity is unavailable.'} as const;
  if (operation==='borrow'||operation==='withdrawLeveraged') {
    return {reason:'Requires qualified independent pricing and enforceable settlement bounds.'} as const;
  }
  if (operation==='withdrawDebtFree') {
    return {reason:'Requires a settlement path that enforces zero debt when mined.'} as const;
  }
  const matches = approvalRows.filter(row=>row.marketId===marketId&&row.operation===operation);
  const row = matches.at(0);
  if (matches.length!==1 || !row || row.dependencyDigest!==dependencyDigest || !hash(row.independentReview) ||
    !hash(row.ownerApproval) || row.independentReview===row.ownerApproval || !atomicUnits(row.amountCap) || !atomicUnits(row.gasCap) ||
    !Number.isSafeInteger(row.expiresAt) || row.expiresAt<=nowSeconds() ||
    (operation==='supply' && (!Number.isInteger(row.stressedUtilizationBps) ||
      (row.stressedUtilizationBps??0)<9_000 || (row.stressedUtilizationBps??0)>=10_000))) {
    return {reason:'Independent transaction review and owner approval are required for this market and operation.'} as const;
  }
  return {approval:Object.freeze({...row})} as const;
}

export async function verifyKinlendToken(rpc: PublicClient, blockNumber: bigint, pin: TokenPin) {
  const address=getAddress(pin.address);
  const at={blockNumber};
  const [implementation,beacon,decimals]=await Promise.all([
    rpc.getStorageAt({address,slot:implementationSlot,...at}), rpc.getStorageAt({address,slot:beaconSlot,...at}),
    rpc.readContract({address,abi:erc20Abi,functionName:'decimals',...at}),
    verifyKinlendCode(rpc,blockNumber,[[address,pin.hash]]),
  ]);
  if (!implementation || !beacon || !exactAddress(addressAt(implementation),pin.beacon?zeroAddress:pin.implementation??zeroAddress) ||
    !exactAddress(addressAt(beacon),pin.beacon??zeroAddress) || decimals!==pin.decimals) {
    throw Error('Token implementation or denomination changed.');
  }
  if (pin.implementation && pin.implementationHash) {
    await verifyKinlendCode(rpc,blockNumber,[[getAddress(pin.implementation),pin.implementationHash]]);
  }
  if (pin.beacon && pin.beaconHash) {
    const beaconAddress=getAddress(pin.beacon);
    const [logic]=await Promise.all([
      rpc.readContract({address:beaconAddress,abi:beaconAbi,functionName:'implementation',...at}),
      verifyKinlendCode(rpc,blockNumber,[[beaconAddress,pin.beaconHash]]),
    ]);
    if (!pin.implementation || !exactAddress(logic,pin.implementation)) throw Error('Token beacon implementation changed.');
  }
}

type LimitState = Pick<Position,'availableLiquidity'|'grossSupply'|'grossDebt'|'sharedCash'|'supplyValue'|'debt'|'collateral'>;
export function kinlendExecutionLimit(operation: KinlendOperation, state: LimitState, walletBalance: bigint,
  amountCap: bigint, stressBps?: number) {
  switch (operation) {
    case 'supply': {
      if (!stressBps || stressBps<9_000 || stressBps>=10_000) return 0n;
      const stressedDebt=state.grossSupply*BigInt(stressBps)/10_000n;
      const incrementalDebt=nonnegative(stressedDebt-state.grossDebt);
      // Require pre-deposit headroom in both market accounting and the shared cash balance.
      const headroom=min(nonnegative(state.sharedCash-incrementalDebt),nonnegative(state.availableLiquidity-incrementalDebt));
      return min(min(walletBalance,amountCap),headroom);
    }
    case 'redeemPartial':
    case 'redeem':
      return min(amountCap,min(state.supplyValue,state.availableLiquidity));
    case 'collateral':
      return min(min(walletBalance,amountCap),maxUint128-state.collateral);
    case 'repay':
      return min(min(walletBalance,amountCap),nonnegative(state.debt-1n));
    case 'repayAll':
      return min(min(walletBalance,amountCap),state.debt);
    default:
      return 0n;
  }
}

const transfersIn=(operation: KinlendOperation) => operation==='supply'||operation==='collateral'||operation==='repay'||operation==='repayAll';
const verifyBlock=async (rpc:PublicClient, state: Pick<Position,'blockNumber'|'blockHash'|'observedAt'>) => {
  const [chain,sealed,latest]=await Promise.all([rpc.getChainId(),rpc.getBlock({blockNumber:state.blockNumber}),rpc.getBlock()]);
  if (chain!==chainId || sealed.hash!==state.blockHash || latest.number<state.blockNumber ||
    Math.abs(nowSeconds()-Number(state.observedAt))>quoteLifetime) {
    throw Error('The market quote is stale or its block changed. Review a fresh quote.');
  }
};

export async function readKinlendExecutionLimit(rpc: PublicClient, request: Omit<DraftRequest,'amount'>) {
  const {marketId,operation}=request;
  const account=getAddress(request.account);
  if (account===zeroAddress) throw Error('Connect the account that owns this position.');
  const release=getKinlendRelease(marketId,operation);
  if (!release.approval) throw Error(release.reason);
  const market=kinlendMarkets.find(item=>item.id===marketId);
  const pins=dependencies.markets.find(item=>item.id===marketId);
  if (!market || !pins || !exactAddress(pins.loan.address,market.params.loanToken) ||
    !exactAddress(pins.collateral.address,market.params.collateralToken)) throw Error('Market dependency record is unavailable.');
  const {approval}=release;
  const position=await readKinlendPosition(rpc,account,chainId,marketId,false);
  const {blockNumber}=position;
  const asset=operation==='collateral'?market.params.collateralToken:market.params.loanToken;
  const at={address:asset,abi:erc20Abi,blockNumber};
  const [walletBalance,allowance]=await Promise.all([
    rpc.readContract({...at,functionName:'balanceOf',args:[account]}),
    transfersIn(operation)?rpc.readContract({...at,functionName:'allowance',args:[account,kinlend.core]}):0n,
    verifyKinlendToken(rpc,blockNumber,pins.loan),verifyKinlendToken(rpc,blockNumber,pins.collateral),
  ]);
  await verifyBlock(rpc,position);
  return {approval,position,asset,market,walletBalance,allowance,
    limit:kinlendExecutionLimit(operation,position,walletBalance,BigInt(approval.amountCap),approval.stressedUtilizationBps)};
}

export async function prepareKinlendMainnet(rpc: PublicClient, request: DraftRequest): Promise<Draft> {
  const {operation,amount}=request;
  const account=getAddress(request.account);
  const {approval:release,position,asset,market,allowance,limit}=await readKinlendExecutionLimit(rpc,request);
  // Operations requiring an atomic debt or price bound cannot reach this path.
  const action=operation as KinlendAction;
  if (kinlendUsesFullPosition(action) ? amount!==0n : amount<=0n) throw Error('Enter a valid amount for this operation.');
  const settlementAmount=operation==='repayAll'?position.debt:operation==='redeem'?position.supplyValue:amount;
  if (settlementAmount<=0n || settlementAmount>limit) throw Error('The requested amount exceeds the current executable limit or available wallet balance.');
  if (operation==='repay' && amount*(position.debtShares+1_000_000n)/(position.grossDebt+1n)===0n) {
    throw Error('The amount rounds down to zero debt shares.');
  }
  if (operation==='supply' && amount*(position.grossShares+1_000_000n)/(position.grossSupply+1n)===0n) {
    throw Error('The amount rounds down to zero supply shares.');
  }
  const approval=transfersIn(operation)&&allowance!==settlementAmount?(allowance===0n?settlementAmount:0n):undefined;
  const to=approval===undefined?kinlend.core:asset;
  const data=approval===undefined?encodeKinlendSettlement(action,market.params,account,amount,position):
    encodeFunctionData({abi:erc20Abi,functionName:'approve',args:[kinlend.core,approval]});
  const transaction={account,to,data,value:0n};
  const simulation=await rpc.call({...transaction,blockTag:'pending'});
  if (approval!==undefined && simulation.data!==toHex(1,{size:32})) throw Error('The token did not confirm the allowance change.');
  if (approval===undefined) verifyKinlendSettlement(action,simulation.data,settlementAmount,position);
  if (transfersIn(operation)) {
    const [currentAllowance,currentBalance]=await Promise.all([
      rpc.readContract({address:asset,abi:erc20Abi,functionName:'allowance',args:[account,kinlend.core],blockTag:'pending'}),
      rpc.readContract({address:asset,abi:erc20Abi,functionName:'balanceOf',args:[account],blockTag:'pending'}),
    ]);
    if (currentAllowance!==allowance || currentBalance<settlementAmount) throw Error('Wallet allowance or balance changed. Review a fresh quote.');
  }
  const gas=await rpc.estimateGas({...transaction,blockTag:'pending'});
  const expiresAt=Math.min(nowSeconds()+quoteLifetime,Number(position.observedAt)+quoteLifetime,release.expiresAt);
  await verifyBlock(rpc,position);
  if (gas<=0n || gas>BigInt(release.gasCap) || expiresAt<=nowSeconds()) throw Error('The gas cap or quote freshness check failed.');
  return Object.freeze({marketId:request.marketId,operation,amount,...transaction,gas,approval,settlementAmount,asset,
    blockNumber:position.blockNumber,blockHash:position.blockHash,expiresAt,approvalDigest:keccak256(toHex(JSON.stringify(release)))});
}

async function verifyWallet(wallet: WalletClient, account: Address) {
  const [chain,[active]]=await Promise.all([wallet.getChainId(),wallet.getAddresses()]);
  if (chain!==chainId || wallet.chain?.id!==chainId || !active || !isAddressEqual(active,account) ||
    (wallet.account && !isAddressEqual(wallet.account.address,account))) throw Error('Use the reviewed account on Elysium Mainnet.');
}

export function assertKinlendPreview(displayed: Draft, current: Draft, now = nowSeconds()) {
  if (now>=displayed.expiresAt || now>=current.expiresAt || current.account!==displayed.account ||
    current.marketId!==displayed.marketId || current.operation!==displayed.operation || current.amount!==displayed.amount ||
    current.to!==displayed.to || current.asset!==displayed.asset || current.data!==displayed.data || current.value!==displayed.value ||
    current.approval!==displayed.approval || current.settlementAmount!==displayed.settlementAmount ||
    current.approvalDigest!==displayed.approvalDigest || current.gas>displayed.gas) {
    throw Error('The transaction changed or the quote expired. Review a fresh quote.');
  }
}

export async function sendKinlendMainnet(rpc: PublicClient, wallet: WalletClient, quote: Draft) {
  const displayed={...quote};
  if (nowSeconds()>=displayed.expiresAt) throw Error('Review a fresh quote before signing.');
  await verifyWallet(wallet,displayed.account);
  const previousBlock=await rpc.getBlock({blockNumber:displayed.blockNumber});
  if (previousBlock.hash!==displayed.blockHash) throw Error('The reviewed quote block changed.');
  const current=await prepareKinlendMainnet(rpc,displayed);
  await verifyWallet(wallet,current.account);
  assertKinlendPreview(displayed,current);
  const transactionHash=await wallet.sendTransaction({chain:wallet.chain!,account:current.account,
    to:current.to,data:current.data,value:current.value,gas:displayed.gas});
  return {hash:transactionHash,quote:current};
}

export async function confirmKinlendMainnet(rpc: PublicClient, transactionHash: Hex, quote: Draft) {
  if (await rpc.getChainId()!==chainId) throw Error('Receipt network could not be verified.');
  const receipt=await rpc.waitForTransactionReceipt({hash:transactionHash,confirmations:2,timeout:30_000});
  if (receipt.transactionHash!==transactionHash) throw Error('The original transaction was replaced.');
  const [mined,block]=await Promise.all([rpc.getTransaction({hash:transactionHash}),rpc.getBlock({blockNumber:receipt.blockNumber})]);
  if (receipt.blockHash!==block.hash || mined.blockHash!==receipt.blockHash || !exactAddress(mined.to,quote.to) ||
    !exactAddress(mined.from,quote.account) || mined.input!==quote.data || mined.value!==quote.value ||
    !exactAddress(receipt.from,quote.account) || !exactAddress(receipt.to,quote.to)) {
    throw Error('The mined transaction differs from the reviewed transaction.');
  }
  if (receipt.status!=='success') return receipt;
  const tokenLogs=receipt.logs.filter(log=>exactAddress(log.address,quote.asset));
  if (quote.approval!==undefined) {
    const [event,...rest]=parseEventLogs({abi:erc20Abi,eventName:'Approval',logs:tokenLogs,strict:true});
    if (!event || rest.length || !exactAddress(event.args.owner,quote.account) ||
      !exactAddress(event.args.spender,kinlend.core) || event.args.value!==quote.approval) throw Error('The approved allowance could not be verified.');
  } else {
    const incoming=transfersIn(quote.operation);
    const [event,...rest]=parseEventLogs({abi:erc20Abi,eventName:'Transfer',logs:tokenLogs,strict:true});
    if (!event || rest.length || !exactAddress(event.args.from,incoming?quote.account:kinlend.core) ||
      !exactAddress(event.args.to,incoming?kinlend.core:quote.account) || event.args.value!==quote.settlementAmount) {
      throw Error('Settlement differs from the quote. Review the confirmed transaction in your wallet.');
    }
  }
  return receipt;
}
