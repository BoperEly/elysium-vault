import { beforeEach, expect, test, vi } from 'vitest';
import { encodeAbiParameters, encodeEventTopics, encodeFunctionData, erc20Abi, getAddress, keccak256, parseAbiParameters,
  toHex, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import dependencies from '../deployments/kinlend-dependencies.json';
import { kinlend, kinlendAnnualizedRates, kinlendMarkets, readKinlendPosition } from '../packages/sdk/src/kinlend';
import { assertKinlendPreview, confirmKinlendMainnet, getKinlendRelease, kinlendExecutionLimit, kinlendOperations,
  prepareKinlendMainnet, sendKinlendMainnet } from '../packages/sdk/src/kinlend-execution';
import { assessKinlendIndependentPrice } from '../packages/sdk/src/kinlend-pricing';
import { realizedStrategyPnl } from '../packages/sdk/src/strategy-accounting';

test('annualizes the observed model rate after utilization and fees without inventing an empty-market APR',()=>{
  const rate=3_170_979_199n;
  expect(kinlendAnnualizedRates(rate,10_000n,0n,0n)?.supplyAprBps).toBe(0n);
  expect(kinlendAnnualizedRates(rate,10_000n,5_000n,100_000_000_000_000_000n)).toEqual({
    borrowAprBps:1000n,supplyAprBps:450n,
  });
  expect(kinlendAnnualizedRates(rate,0n,0n,0n)).toBeNull();
  expect(kinlendAnnualizedRates(null,100n,0n,0n)).toBeNull();
});

test('realized strategy P&L retains both partial-exit gains and losses',()=>{
  expect(realizedStrategyPnl([{proceeds:900n,cost:700n},{proceeds:50n,cost:200n}])).toBe(50n);
  expect(realizedStrategyPnl([{proceeds:0n,cost:77n}])).toBe(-77n);
});

const {approvalRows}=vi.hoisted(()=>({approvalRows:[] as unknown[]}));
vi.mock('../deployments/kinlend-operation-approvals.json',()=>({default:approvalRows}));
vi.mock('../packages/sdk/src/kinlend',async importOriginal=>({
  ...await importOriginal<typeof import('../packages/sdk/src/kinlend')>(),
  readKinlendPosition:vi.fn(),
  verifyKinlendCode:vi.fn(),
}));

const word=(n:number)=>toHex(n,{size:32});
const blockHash=word(50);
const owner=getAddress('0x0000000000000000000000000000000000000123');
const stranger=getAddress('0x0000000000000000000000000000000000000456');
const amount=10n;
const marketId=kinlend.id;
const collateral=kinlend.params.collateralToken;
const now=()=>Math.floor(Date.now()/1000);
const intent={marketId,operation:'collateral' as const,account:owner,amount};
const snapshot={
  grossSupply:1_000n,grossShares:1_000_000_000n,grossDebt:800n,debtShares:800_000_000n,
  availableLiquidity:120n,sharedCash:120n,supplyValue:300n,suppliedShares:300_000_000n,debt:90n,borrowedShares:90_000_000n,collateral:15n,
};
const review=()=>({
  marketId,operation:'collateral',dependencyDigest:keccak256(toHex(JSON.stringify(dependencies))),
  independentReview:word(2),ownerApproval:word(3),amountCap:'100',gasCap:'200000',expiresAt:now()+1000,
});
const allow=(operations=['collateral'])=>approvalRows.push(...operations.map(operation=>({...review(),operation})));
const settlementBlock={number:50n,hash:blockHash};

function fakeRpc(allowance=0n) {
  const pin=dependencies.markets[0];
  return {
    getBlock:vi.fn(async()=>settlementBlock),getChainId:vi.fn(async()=>99901),
    getStorageAt:vi.fn(async ({address,slot}:{address:Address;slot:Hex})=>{
      const loan=address===kinlend.params.loanToken;
      const isBeacon=slot.startsWith('0xa3f0');
      if (loan&&isBeacon&&'beacon' in pin.loan) return '0x'+pin.loan.beacon?.slice(2).padStart(64,'0');
      if (!loan&&!isBeacon&&'implementation' in pin.collateral) return '0x'+pin.collateral.implementation?.slice(2).padStart(64,'0');
      return word(0);
    }),
    readContract:vi.fn(async({address,functionName}:{address:Address;functionName:string})=>{
      if (functionName==='implementation') return pin.loan.implementation;
      if (functionName==='decimals') return address===kinlend.params.loanToken?6:18;
      return functionName==='allowance'?allowance:100n;
    }),
    call:vi.fn(async()=>({data:word(1)})),estimateGas:vi.fn(async()=>91_000n),
    waitForTransactionReceipt:vi.fn(),getTransaction:vi.fn(),
  };
}
const publicClient=(rpc:ReturnType<typeof fakeRpc>)=>rpc as unknown as PublicClient;
function fakeWallet(address=owner,chain=99901) {
  return {chain:{id:chain},getChainId:vi.fn(async()=>chain),getAddresses:vi.fn(async()=>[address]),
    sendTransaction:vi.fn(async()=>word(1000))};
}
const walletClient=(wallet:ReturnType<typeof fakeWallet>)=>wallet as unknown as WalletClient;

beforeEach(()=>{
  vi.clearAllMocks();
  approvalRows.length=0;
  vi.mocked(readKinlendPosition).mockResolvedValue({...snapshot,owner,blockNumber:50n,blockHash,observedAt:BigInt(now())} as
    Awaited<ReturnType<typeof readKinlendPosition>>);
});

test('all markets fail closed and a review authorizes only one exact operation',async()=>{
  for (const market of kinlendMarkets) {
    for (const operation of Object.keys(kinlendOperations) as (keyof typeof kinlendOperations)[]) {
      expect(getKinlendRelease(market.id,operation).approval).toBeUndefined();
    }
  }
  const rpc=fakeRpc();
  await expect(prepareKinlendMainnet(publicClient(rpc),intent)).rejects.toThrow('owner approval');
  expect(rpc.call).not.toHaveBeenCalled();
  allow(['repay','borrow','withdrawLeveraged','withdrawDebtFree']);
  expect(getKinlendRelease(marketId,'repay').approval).toBeDefined();
  expect(getKinlendRelease(marketId,'repayAll').approval).toBeUndefined();
  expect(getKinlendRelease(marketId,'borrow').approval).toBeUndefined();
  expect(getKinlendRelease(marketId,'withdrawLeveraged').approval).toBeUndefined();
  expect(getKinlendRelease(marketId,'withdrawDebtFree').approval).toBeUndefined();
  approvalRows.push({...review(),dependencyDigest:word(999)});
  expect(getKinlendRelease(marketId,'collateral').approval).toBeUndefined();
});

test('liquidity and stress bind supplier operations independently from debt reduction',()=>{
  expect(kinlendExecutionLimit('redeem',snapshot,0n,500n)).toBe(120n);
  expect(kinlendExecutionLimit('supply',snapshot,100n,100n,9_000)).toBe(0n);
  const liquid={...snapshot,grossSupply:10_000_000n,grossDebt:0n,sharedCash:10_000_000n,availableLiquidity:10_000_000n};
  expect(kinlendExecutionLimit('supply',liquid,1_000_000n,2_000_000n,9_000)).toBe(1_000_000n);
  expect(kinlendExecutionLimit('supply',snapshot,100n,100n,9_500)).toBe(0n);
  const dry={...snapshot,availableLiquidity:0n,sharedCash:0n};
  expect(kinlendExecutionLimit('redeemPartial',dry,100n,500n)).toBe(0n);
  expect(kinlendExecutionLimit('repay',dry,100n,100n)).toBe(89n);
  expect(kinlendExecutionLimit('repayAll',dry,100n,100n)).toBe(90n);
  expect(kinlendExecutionLimit('collateral',dry,100n,20n)).toBe(20n);
});

test('reset and bounded approval are separate from settlement and preflight catches dependency changes',async()=>{
  allow();
  const approval=await prepareKinlendMainnet(publicClient(fakeRpc()),intent);
  expect(approval.data).toBe(encodeFunctionData({abi:erc20Abi,functionName:'approve',args:[kinlend.core,amount]}));
  expect(approval.to).toBe(collateral);
  expect(approval.approval).toBe(amount);
  expect((await prepareKinlendMainnet(publicClient(fakeRpc(amount+1n)),intent)).approval).toBe(0n);
  const rpc=fakeRpc(amount);
  const settlement=await prepareKinlendMainnet(publicClient(rpc),intent);
  expect(settlement.approval).toBeUndefined();
  expect(settlement.to).toBe(kinlend.core);
  expect(rpc.call).toHaveBeenCalledWith(expect.objectContaining({account:owner,blockTag:'pending'}));
  expect(readKinlendPosition).toHaveBeenCalledWith(expect.anything(),owner,99901,marketId,false);
  expect(()=>assertKinlendPreview(approval,settlement)).toThrow('transaction changed');
  rpc.getStorageAt.mockResolvedValue(word(9));
  await expect(prepareKinlendMainnet(publicClient(rpc),intent)).rejects.toThrow('implementation or denomination changed');
});

test('signing rejects stale quotes, a changed account, chain, or destination and propagates wallet or RPC failure',async()=>{
  allow();
  const rpc=fakeRpc(amount);
  const client=publicClient(rpc);
  const quote=await prepareKinlendMainnet(client,intent);
  const wallet=fakeWallet();
  const sign=(draft=quote, signer=wallet)=>sendKinlendMainnet(client,walletClient(signer),draft);
  await expect(sign({...quote,expiresAt:0})).rejects.toThrow('fresh quote');
  await expect(sign(quote,fakeWallet(stranger))).rejects.toThrow('reviewed account');
  await expect(sign(quote,fakeWallet(owner,31337))).rejects.toThrow('reviewed account');
  await expect(sign({...quote,to:stranger})).rejects.toThrow('transaction changed');
  await expect(sign({...quote,blockHash:word(99)})).rejects.toThrow('block changed');
  rpc.call.mockRejectedValueOnce(Error('RPC unavailable'));
  await expect(sign()).rejects.toThrow('RPC unavailable');
  expect(wallet.sendTransaction).not.toHaveBeenCalled();
  wallet.sendTransaction.mockRejectedValueOnce(Error('Signature rejected'));
  await expect(sign()).rejects.toThrow('Signature rejected');
  await expect(sign()).resolves.toMatchObject({hash:word(1000)});
  expect(wallet.sendTransaction).toHaveBeenLastCalledWith(expect.objectContaining({account:owner,to:kinlend.core,data:quote.data,value:0n}));
});

test('repayment never signs a changed share settlement or consumes a changed allowance',async()=>{
  allow(['repay','repayAll']);
  const request={...intent,operation:'repayAll' as const,amount:0n};
  const rpc=fakeRpc(90n);
  const client=publicClient(rpc);
  const result=(assets:bigint,shares:bigint)=>({data:encodeAbiParameters(parseAbiParameters('uint256,uint256'),[assets,shares])});
  rpc.call.mockResolvedValueOnce(result(91n,snapshot.borrowedShares));
  await expect(prepareKinlendMainnet(client,request)).rejects.toThrow('simulated settlement differs');
  rpc.call.mockResolvedValueOnce(result(90n,snapshot.borrowedShares));
  const quote=await prepareKinlendMainnet(client,request);
  expect(quote.settlementAmount).toBe(90n);
  expect(quote.to).toBe(kinlend.core);
  const readContract=rpc.readContract.getMockImplementation()!;
  rpc.readContract.mockImplementation(async(args)=>{
    if (args.functionName==='allowance'&&'blockTag' in args) return 91n;
    return readContract(args);
  });
  rpc.call.mockResolvedValueOnce(result(90n,snapshot.borrowedShares));
  await expect(prepareKinlendMainnet(client,request)).rejects.toThrow('allowance or balance changed');
});

test('receipt rejects replacements and unexpected approval spenders and reports reverts',async()=>{
  allow();
  const rpc=fakeRpc();
  const quote=await prepareKinlendMainnet(publicClient(rpc),intent);
  const txHash=word(1000);
  const log=(spender:Address)=>({
    address:collateral,topics:encodeEventTopics({abi:erc20Abi,eventName:'Approval',args:{owner,spender}}),
    data:encodeAbiParameters(parseAbiParameters('uint256'),[amount]),
  });
  const receipt={transactionHash:txHash,status:'success',blockNumber:50n,blockHash,from:owner,to:collateral,logs:[log(kinlend.core)]};
  rpc.getTransaction.mockResolvedValue({blockHash,from:owner,to:collateral,input:quote.data,value:0n});
  const confirm=()=>confirmKinlendMainnet(publicClient(rpc),txHash,quote);
  rpc.waitForTransactionReceipt.mockResolvedValueOnce({...receipt,transactionHash:word(999)});
  await expect(confirm()).rejects.toThrow('replaced');
  rpc.waitForTransactionReceipt.mockResolvedValueOnce({...receipt,logs:[log(stranger)]});
  await expect(confirm()).rejects.toThrow('allowance could not be verified');
  rpc.waitForTransactionReceipt.mockResolvedValueOnce({...receipt,status:'reverted',logs:[]});
  await expect(confirm()).resolves.toMatchObject({status:'reverted'});
  rpc.waitForTransactionReceipt.mockResolvedValueOnce(receipt);
  await expect(confirm()).resolves.toMatchObject({status:'success'});
});

test('pricing requires authenticated independent exact-asset observations within age, confidence, depth and deviation limits',async()=>{
  const pair={chainId:99901,base:collateral,quote:kinlend.params.loanToken};
  const observation={...pair,observedAt:90,price:10_000n,confidence:25n,depthInQuoteUnits:1_000n};
  const policy={pair,protocolIndependenceGroup:word(10),maximumAgeSeconds:20,maximumConfidenceBps:100,
    maximumDeviationBps:200,minimumDepthInQuoteUnits:100n};
  const feed=(authority:number,overrides:Partial<typeof observation>={},group=authority)=>({
    evidence:word(1),source:{authority:word(authority),independenceGroup:word(group),verify:async()=>({...observation,...overrides})},
  });
  const assess=(source:ReturnType<typeof feed>)=>assessKinlendIndependentPrice(policy,observation,[feed(1),source],100);
  await expect(assess(feed(2))).resolves.toBe(true);
  for (const unqualified of [feed(2,{},1),feed(2,{base:stranger}),feed(2,{observedAt:79}),feed(2,{depthInQuoteUnits:99n}),
    feed(2,{confidence:101n}),feed(2,{price:10_201n})]) await expect(assess(unqualified)).resolves.toBe(false);
});
