export type Profile = 'conservative' | 'balanced' | 'advanced';

interface PriceObservation {
  source: string;
  observedAt: number;
  quotePerAssetWad: bigint;
}

export interface Evaluation {
  chainId: number;
  vault: string;
  strategy: string;
  observationBlock: bigint;
  now: number;
  observedAt: number;
  lastExecutedAt: number | null;
  enabled: boolean;
  risk: 'low' | 'medium' | 'high';
  exitAvailable: boolean;
  liquidAssets: bigint;
  eligibleCapital: bigint;
  existingAllocation: bigint;
  requestedAllocation: bigint;
  observedStrategyProfit: bigint;
  expectedGrossBenefit: bigint;
  gasCost: bigint;
  expectedProtocolFees: bigint;
  expectedOperatingCost: bigint;
  expectedSlippageCost: bigint;
  expectedImpermanentLoss: bigint;
  exposureBps: number;
  slippageBps: number;
  marketPrice?: PriceObservation;
  referencePrice?: PriceObservation;
}

const policies = {
  conservative: { maxBps: 500n, maxSlippageBps: 30, cooldown: 21_600, maxExposureBps: 2_500 },
  balanced: { maxBps: 2_000n, maxSlippageBps: 60, cooldown: 14_400, maxExposureBps: 5_000 },
  advanced: { maxBps: 2_000n, maxSlippageBps: 75, cooldown: 7_200, maxExposureBps: 7_500 },
} as const;

export function evaluate(input: Evaluation, profile: Profile, minimumBenefit: bigint, advancedEnabled = false) {
  const policy = policies[profile];
  const reason: string[] = [];
  const id = [input.chainId, input.vault.toLowerCase(), input.strategy.toLowerCase(), input.observationBlock, input.requestedAllocation].join('/');
  const costs = [input.gasCost, input.expectedProtocolFees, input.expectedOperatingCost,
    input.expectedSlippageCost, input.expectedImpermanentLoss];
  const costsKnown = costs.every(cost => typeof cost === 'bigint' && cost >= 0n);
  const netBenefit = costsKnown ? costs.reduce((remaining, cost) => remaining - cost, input.expectedGrossBenefit) : null;

  if (profile === 'advanced' && !advancedEnabled) reason.push('Advanced profile disabled');
  if (minimumBenefit <= 0n || input.observationBlock <= 0n || input.eligibleCapital <= 0n ||
    input.existingAllocation < 0n || input.requestedAllocation <= 0n || !costsKnown) reason.push('Invalid observation or bound');
  if (!input.enabled || !input.exitAvailable) reason.push('Strategy or exit unavailable');
  if (!Number.isSafeInteger(input.now) || !Number.isSafeInteger(input.observedAt) ||
    input.observedAt > input.now || input.now - input.observedAt > 120) reason.push('Oracle observation unavailable or stale');
  const market = input.marketPrice;
  const reference = input.referencePrice;
  if (!market || !reference || !market.source || !reference.source || market.source === reference.source ||
    [market,reference].some(price => !Number.isSafeInteger(price.observedAt) || price.observedAt > input.now ||
      input.now-price.observedAt > 120 || price.quotePerAssetWad <= 0n)) {
    reason.push('Fresh independent price required');
  } else {
    const delta = market.quotePerAssetWad - reference.quotePerAssetWad;
    if ((delta < 0n ? -delta : delta)*10000n > reference.quotePerAssetWad*100n) reason.push('Price deviation limit');
  }
  if (input.lastExecutedAt !== null) {
    if (!Number.isSafeInteger(input.lastExecutedAt) || input.lastExecutedAt < 0 || input.lastExecutedAt > input.now) {
      reason.push('Execution history unavailable or invalid');
    } else if (input.now - input.lastExecutedAt < policy.cooldown) reason.push('Cooldown active');
  }
  if (input.requestedAllocation > input.liquidAssets) reason.push('Insufficient liquidity');
  if (input.existingAllocation + input.requestedAllocation > input.eligibleCapital * policy.maxBps / 10_000n) reason.push('Allocation limit');
  if (!Number.isInteger(input.exposureBps) || input.exposureBps < 0 || input.exposureBps > policy.maxExposureBps) reason.push('Exposure limit');
  if (!Number.isInteger(input.slippageBps) || input.slippageBps < 0 || input.slippageBps > policy.maxSlippageBps) reason.push('Slippage limit');
  if (input.risk === 'high' || (profile === 'conservative' && input.risk !== 'low')) reason.push('Protocol risk exceeds profile');
  if (input.observedStrategyProfit <= 0n || netBenefit === null || netBenefit < minimumBenefit) reason.push('Insufficient observed or expected net benefit');

  return { id, mode: 'dry-run' as const, eligible: reason.length === 0, netBenefit, reason };
}

export function disabledStrategies(activeCount: number) {
  return { mode: 'dry-run', eligible: false, activeCount, reason: 'No approved production strategy', broadcast: false } as const;
}

export type DryRunTransport = {
  call: () => Promise<unknown>;
  estimateGas: () => Promise<bigint>;
  maximumGas?: bigint;
  permissionAvailable?: () => Promise<boolean>;
  circuitOpen?: () => boolean;
};

type SimulationCache = {
  completed: Map<string, bigint>;
  inFlight: Map<string, Promise<bigint>>;
};

export class DryRunExecutor {
  private readonly simulations = new WeakMap<DryRunTransport, SimulationCache>();

  simulate(decision: ReturnType<typeof evaluate>, transport: DryRunTransport) {
    if (!decision.eligible) return Promise.reject(new Error(decision.reason.join(', ')));
    if (transport.circuitOpen?.()) return Promise.reject(Error('Executor circuit is open'));
    let cache = this.simulations.get(transport);
    if (!cache) {
      cache = { completed: new Map(), inFlight: new Map() };
      this.simulations.set(transport, cache);
    }
    const { completed, inFlight } = cache;
    const cached = transport.permissionAvailable ? undefined : completed.get(decision.id);
    if (cached !== undefined) return this.checkResult(Promise.resolve(cached), transport);
    const existing = inFlight.get(decision.id);
    if (existing) return this.checkResult(existing, transport);
    const promise = this.run(transport).then(gas => {
      if (!transport.permissionAvailable) {
        if (completed.size >= 256) completed.clear();
        completed.set(decision.id, gas);
      }
      return gas;
    }).finally(() => inFlight.delete(decision.id));
    inFlight.set(decision.id, promise);
    return promise;
  }

  private async run(transport: DryRunTransport) {
    if (transport.permissionAvailable && !await transport.permissionAvailable()) throw Error('Executor permission revoked');
    await transport.call();
    return this.checkResult(transport.estimateGas(), transport);
  }

  private async checkResult(result: Promise<bigint>, transport: DryRunTransport) {
    const gas = await result;
    if (gas <= 0n) throw Error('Invalid gas quote');
    if (transport.maximumGas !== undefined && gas > transport.maximumGas) throw Error('Gas budget exceeded');
    if (transport.circuitOpen?.()) throw Error('Executor circuit is open');
    if (transport.permissionAvailable && !await transport.permissionAvailable()) throw Error('Executor permission revoked');
    return gas;
  }
}
