import { expect, test } from 'vitest';
import { createPublicClient, createTestClient, createWalletClient, erc20Abi, http, parseAbi, parseEther, type Address } from 'viem';
import { checkKinlendDraft, kinlend, kinlendMarkets, prepareKinlend, readKinlendPosition, type KinlendAction } from '../packages/sdk/src/kinlend';

const url = process.env.KINLEND_FORK_RPC;

test('only the reviewed market may prepare drafts and its position limits fail closed', () => {
  const position = { availableLiquidity:100n,supplyValue:150n,suppliedShares:150_000_000n,debt:20n,collateral:100n,
    borrowCapacity:30n,withdrawableCollateral:15n };
  expect(kinlendMarkets).toHaveLength(12);
  for (const market of kinlendMarkets.filter(market=>market.id!==kinlend.id)) {
    expect(()=>checkKinlendDraft(market.id,99901,'supply',1n,position)).toThrow('position reads only');
  }
  expect(()=>checkKinlendDraft(kinlend.id,99901,'borrow',30n,position)).toThrow('independent pricing');
  expect(()=>checkKinlendDraft(kinlend.id,31337,'borrow',30n,position)).not.toThrow();
  expect(()=>checkKinlendDraft(kinlend.id,31337,'borrow',31n,position)).toThrow('position limit');
  expect(()=>checkKinlendDraft(kinlend.id,31337,'withdraw',16n,position)).toThrow('position limit');
  expect(()=>checkKinlendDraft(kinlend.id,31337,'withdraw',15n,{...position,withdrawableCollateral:null})).toThrow('oracle is unavailable');
  expect(()=>checkKinlendDraft(kinlend.id,31337,'redeem',0n,position)).toThrow('sufficient available liquidity');
  expect(()=>checkKinlendDraft(kinlend.id,31337,'repay',21n,position)).toThrow();
  expect(()=>checkKinlendDraft(kinlend.id,99901,'repayAll',0n,{...position,borrowCapacity:null})).not.toThrow();
  expect(()=>checkKinlendDraft(kinlend.id,99901,'redeemPartial',101n,position)).toThrow('sufficient available liquidity');
  expect(()=>checkKinlendDraft(kinlend.id,99901,'redeemPartial',100n,position)).not.toThrow();
});

test.skipIf(!url)('Kinlend unsigned drafts settle through the user account on the disposable fork', async () => {
  if (!url || !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(url)) throw Error('Use a loopback fork RPC.');
  const transport = http(url,{ timeout:30_000 });
  const rpc = createPublicClient({ transport });
  const wallet = createWalletClient({ transport });
  const anvil = createTestClient({ mode:'anvil', transport });
  expect(await rpc.getChainId()).toBe(31337);
  expect(await rpc.request({method:'web3_clientVersion'})).toMatch(/^anvil\//i);
  const accounts = await wallet.getAddresses();
  const owner:Address = accounts[accounts.length-1];
  const {loanToken,collateralToken} = kinlend.params;
  const snapshot = await anvil.snapshot();
  try {
    await anvil.setBalance({address:owner,value:parseEther('100')});
    const held = (token:Address) => rpc.readContract({address:token,abi:erc20Abi,functionName:'balanceOf',args:[owner]});
    const position = () => readKinlendPosition(rpc,owner,31337);
    const wrapped = await wallet.writeContract({
      address:collateralToken,abi:parseAbi(['function deposit() payable']),functionName:'deposit',
      account:owner,chain:null,value:parseEther('0.3'),
    });
    expect((await rpc.waitForTransactionReceipt({hash:wrapped})).status).toBe('success');
    const balancesBefore = [await held(loanToken),await held(collateralToken)];
    const run = async (action:KinlendAction,amount:bigint) => {
      for (let i=0;i<3;i++) {
        const draft = await prepareKinlend(rpc,owner,31337,action,amount);
        expect(draft.account).toBe(owner);
        if (draft.approval!==undefined) expect([0n,draft.settlementAmount]).toContain(draft.approval);
        const hash = await wallet.sendTransaction({account:owner,chain:null,to:draft.to,data:draft.data,
          gas:draft.gas*12n/10n,value:draft.value});
        const receipt = await rpc.waitForTransactionReceipt({hash});
        expect(receipt.status).toBe('success');
        expect(receipt.transactionHash).toBe(hash);
        if (draft.approval===undefined) return;
      }
      throw Error('Unsigned operation never reached the protocol.');
    };
    await run('collateral',parseEther('0.2'));
    expect((await position()).collateral).toBe(parseEther('0.2'));
    await run('borrow',1_000_000n);
    expect(await held(loanToken)).toBe(balancesBefore[0]+1_000_000n);
    const borrowed = await position();
    expect(borrowed.debt).toBeGreaterThanOrEqual(1_000_000n);
    expect(borrowed.ltvBps).toBeGreaterThan(0n);
    expect(borrowed.liquidationEligible).toBe(false);
    await run('supply',100_000n);
    expect((await position()).suppliedShares).toBeGreaterThan(0n);
    await run('redeemPartial',50_000n);
    expect((await position()).supplyValue).toBeLessThan(100_000n);
    await run('redeem',0n);
    expect((await position()).suppliedShares).toBe(0n);
    await run('repay',500_000n);
    expect((await position()).debt).toBeLessThan(borrowed.debt);
    await run('withdraw',parseEther('0.01'));
    expect((await position()).collateral).toBe(parseEther('0.19'));
    expect(await held(collateralToken)).toBe(balancesBefore[1]-parseEther('0.19'));
    const router='0x2d01411773c8C24805306E89A41F7855C3c4Fe65';
    const amountIn=parseEther('0.01');
    const approval=await wallet.writeContract({address:collateralToken,abi:erc20Abi,
      functionName:'approve',args:[router,amountIn],account:owner,chain:null});
    expect((await rpc.waitForTransactionReceipt({hash:approval})).status).toBe('success');
    const swap=await wallet.writeContract({address:router,account:owner,chain:null,abi:parseAbi([
      'function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) payable returns(uint256)',
    ]),functionName:'exactInputSingle',args:[{tokenIn:collateralToken,tokenOut:loanToken,fee:500,recipient:owner,
      amountIn,amountOutMinimum:1n,sqrtPriceLimitX96:0n}]});
    expect((await rpc.waitForTransactionReceipt({hash:swap})).status).toBe('success');
    await run('repayAll',0n);
    expect((await position()).borrowedShares).toBe(0n);
    await run('withdraw',parseEther('0.19'));
    expect((await position()).collateral).toBe(0n);
  } finally {
    await anvil.revert({id:snapshot});
  }
},180_000);
