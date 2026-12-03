import { describe, expect, it, vi } from 'vitest';
import { DryRunExecutor, evaluate, type Evaluation } from '../executor/src/engine';

const good: Evaluation = {
  chainId: 99901, vault: 'vault', strategy: 'strategy', observationBlock: 50n, now: 10_000, observedAt: 9980,
  lastExecutedAt: null, enabled: true, risk: 'low', exitAvailable: true, liquidAssets: 100n, eligibleCapital: 1_000n,
  existingAllocation: 0n, requestedAllocation: 50n, observedStrategyProfit: 25n, expectedGrossBenefit: 25n,
  gasCost: 3n, expectedProtocolFees: 1n, expectedOperatingCost: 2n, expectedSlippageCost: 4n,
  expectedImpermanentLoss: 2n, exposureBps: 500, slippageBps: 20,
  marketPrice: {source:'pool-twap',observedAt:9980,quotePerAssetWad:100n},
  referencePrice: {source:'verified-reference-test',observedAt:9980,quotePerAssetWad:100n},
};

describe('dry-run policy', () => {
  it('prices all costs in the input asset and applies the minimum benefit', () => {
    expect(evaluate(good, 'conservative', 10n)).toMatchObject({ eligible: true, netBenefit: 13n, mode: 'dry-run' });
    expect(evaluate(good, 'conservative', 14n).eligible).toBe(false);
    expect(evaluate({...good,expectedOperatingCost:-1n}, 'conservative', 1n)).toMatchObject({eligible:false,netBenefit:null});
    expect(evaluate({...good,lastExecutedAt:NaN}, 'conservative', 1n).eligible).toBe(false);
  });

  it('fails closed for stale data, slippage, excessive allocation and unavailable exit', () => {
    const decision = evaluate({ ...good, observedAt: 0, exitAvailable: false, requestedAllocation: 250n, slippageBps: 61 }, 'balanced', 1n);
    expect(decision.reason).toEqual(expect.arrayContaining(['Oracle observation unavailable or stale', 'Strategy or exit unavailable', 'Allocation limit', 'Slippage limit']));
    expect(decision.eligible).toBe(false);
    expect(evaluate(good, 'advanced', 1n).reason).toContain('Advanced profile disabled');
    expect(evaluate({ ...good, lastExecutedAt: 9500 }, 'balanced', 1n).reason).toContain('Cooldown active');
  });

  it('deduplicates concurrent and subsequent dry runs', async () => {
    const engine = new DryRunExecutor();
    const call = vi.fn(async () => undefined);
    const estimateGas = vi.fn(async () => 21000n);
    const decision = evaluate(good, 'conservative', 10n);
    const transport = { call, estimateGas };
    expect(await Promise.all([engine.simulate(decision, transport), engine.simulate(decision, transport)])).toEqual([21000n, 21000n]);
    expect(await engine.simulate(decision, transport)).toBe(21000n);
    expect(call).toHaveBeenCalledTimes(1);
    expect(estimateGas).toHaveBeenCalledTimes(1);
  });

  it('leaves a failed simulation eligible for retry', async () => {
    const engine = new DryRunExecutor();
    const decision = evaluate(good, 'balanced', 10n);
    const call = vi.fn<() => Promise<unknown>>().mockRejectedValueOnce(Error('RPC offline')).mockResolvedValueOnce(undefined);
    const estimateGas = async () => 100n;
    await expect(engine.simulate(decision, { call, estimateGas })).rejects.toThrow('RPC offline');
    await expect(engine.simulate(decision, { call, estimateGas })).resolves.toBe(100n);
  });

  it('never reuses another transport’s successful simulation or permission result', async () => {
    const engine = new DryRunExecutor();
    const decision = evaluate(good, 'balanced', 10n);
    const accepted = {call:async()=>undefined,estimateGas:async()=>100n};
    const rejected = {call:vi.fn(async()=>{throw Error('Different simulation rejected');}),estimateGas:async()=>100n};
    const first = engine.simulate(decision,accepted);
    await expect(engine.simulate(decision,rejected)).rejects.toThrow('Different simulation rejected');
    await expect(first).resolves.toBe(100n);
    await expect(engine.simulate(decision,rejected)).rejects.toThrow('Different simulation rejected');
    expect(rejected.call).toHaveBeenCalledTimes(2);
  });

  it('rejects unavailable, circular, stale and divergent price observations', () => {
    expect(evaluate({...good,referencePrice:undefined}, 'balanced', 1n).reason).toContain('Fresh independent price required');
    expect(evaluate({...good,referencePrice:good.marketPrice}, 'balanced', 1n).reason).toContain('Fresh independent price required');
    expect(evaluate({...good,referencePrice:{...good.referencePrice!,observedAt:7000}}, 'balanced', 1n).eligible).toBe(false);
    expect(evaluate({...good,referencePrice:{...good.referencePrice!,quotePerAssetWad:90n}}, 'balanced', 1n).reason).toContain('Price deviation limit');
  });

  it('rechecks revocation and circuit state, and enforces the gas budget', async () => {
    const decision=evaluate(good,'balanced',1n);
    const engine=new DryRunExecutor();
    let allowed=true;
    const transport={permissionAvailable:async()=>allowed,call:async()=>null,estimateGas:async()=>10n};
    await expect(engine.simulate(decision,{...transport,maximumGas:9n})).rejects.toThrow('Gas budget');
    await expect(engine.simulate(decision,{...transport,circuitOpen:()=>true})).rejects.toThrow('circuit');
    await expect(engine.simulate(decision,transport)).resolves.toBe(10n);
    allowed=false;
    await expect(engine.simulate(decision,transport)).rejects.toThrow('revoked');
  });
});
