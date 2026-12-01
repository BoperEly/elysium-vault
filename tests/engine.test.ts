import { describe, expect, it, vi } from 'vitest';
import { DryRunExecutor, evaluate, type Evaluation } from '../executor/src/engine';

const good: Evaluation = {
  chainId: 99901, vault: 'vault', strategy: 'strategy', observationBlock: 50n, now: 10_000, observedAt: 9980,
  lastExecutedAt: null, enabled: true, risk: 'low', exitAvailable: true, liquidAssets: 100n, eligibleCapital: 1_000n,
  existingAllocation: 0n, requestedAllocation: 50n, observedStrategyProfit: 25n, expectedGrossBenefit: 25n,
  gasCost: 3n, expectedSlippageCost: 4n, expectedImpermanentLoss: 2n, exposureBps: 500, slippageBps: 20,
};

describe('dry-run policy', () => {
  it('prices all costs in the input asset and applies the minimum benefit', () => {
    expect(evaluate(good, 'conservative', 10n)).toMatchObject({ eligible: true, netBenefit: 16n, mode: 'dry-run' });
    expect(evaluate(good, 'conservative', 17n).eligible).toBe(false);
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
});
