export type Eligibility =
  | 'Eligible for further review'
  | 'Insufficient liquidity'
  | 'Unsafe pricing'
  | 'Unverified security'
  | 'Negative expected net return'
  | 'Unavailable';

export interface Opportunity {
  id: string;
  venue: string;
  market: string;
  chainId: 99901;
  block: string;
  blockHash: string;
  timestamp: number;
  fromBlock: string;
  contract: string;
  source: string;
  kind: 'lending' | 'liquidity';
  supplied: string | null;
  borrowed: string | null;
  withdrawable: string | null;
  utilizationBps: number | null;
  tokenBalances: { token: string; amount: string }[] | null;
  activeLiquidity: string | null;
  swaps: number | null;
  volume: string | null;
  fill: { input: string; output: string; slippageBps: number; gasUnits: string | null } | null;
  sampledSupplyAprBps: number | null;
  sampledBorrowAprBps?: number | null;
  marketFeeBps?: number | null;
  accruedInterest: string | null;
  realizedBadDebt: string | null;
  oracleReadable: boolean | null;
  marketOraclePrice: string | null;
  independentPricing: boolean;
  securityReviewed: boolean;
  owner: string | null;
  liquidationRisk: string;
  gasPriceWei: string | null;
  unavailableReason: string | null;
  wrappedStakingExposure?: { underlying: 'WHYPE'; receiptToken: 'kHYPE'; immediateRedemptionVerified: false };
}

export const directTestPosition=1_000_000n;
export const directStressUtilizationBps=9_000;
const maxZero=(value:bigint)=>value>0n?value:0n;

export function stressedLendingExit(supply:bigint,debt:bigint,cashBound:bigint,stressBps:number) {
  if (supply<0n||debt<0n||debt>supply||cashBound<0n||!Number.isInteger(stressBps)||stressBps<9_000||stressBps>=10_000) return 0n;
  const stressedDebt=(supply*BigInt(stressBps)+9_999n)/10_000n;
  const liquidity=supply-debt<cashBound?supply-debt:cashBound;
  return maxZero(liquidity-maxZero(stressedDebt-debt));
}

export function screenDirectLending(row:Opportunity,now:number,maximumAgeSeconds:number) {
  if (row.kind!=='lending') return null;
  const {supplied,borrowed,withdrawable}=row;
  const availableCash=withdrawable===null?null:BigInt(withdrawable);
  const exit=row.unavailableReason||now<row.timestamp||now-row.timestamp>maximumAgeSeconds||
    supplied===null||borrowed===null||availableCash===null?null:
      stressedLendingExit(BigInt(supplied),BigInt(borrowed),availableCash,directStressUtilizationBps);
  return {
    positionMicroUSDC:directTestPosition.toString(),stressUtilizationBps:directStressUtilizationBps,
    stressedExitMicroUSDC:exit?.toString()??null,
    status:exit===null?'Unavailable':exit<directTestPosition?'Insufficient stressed exit':
      !row.securityReviewed?'Security review required':'Execution review required',
    borrowStatus:exit===null||availableCash===null?'Unavailable':availableCash<directTestPosition?'Insufficient liquidity':
      !row.independentPricing||row.oracleReadable!==true?'Qualified pricing required':'Execution review required',
    productionEnabled:false as const,
  };
}

export interface DiscoveryPolicy {
  allocation: bigint;
  withdrawalBufferBps: number;
  maxUtilizationBps: number;
  maxSlippageBps: number;
  horizonDays: number;
  maximumAgeSeconds: number;
  executionCost: bigint | null;
}

export const defaultDiscoveryPolicy: DiscoveryPolicy = {
  allocation: 100_000_000n,
  withdrawalBufferBps: 20_000,
  maxUtilizationBps: 8_000,
  maxSlippageBps: 50,
  horizonDays: 30,
  maximumAgeSeconds: 1200,
  executionCost: null,
};

export function classifyOpportunity(row: Opportunity, policy: DiscoveryPolicy, now: number) {
  const reasons: string[] = [];
  const unavailable = row.unavailableReason || now < row.timestamp || now - row.timestamp > policy.maximumAgeSeconds;
  if (unavailable) reasons.push(row.unavailableReason || 'Evidence is stale or dated in the future.');
  const neededCash = (policy.allocation * BigInt(policy.withdrawalBufferBps) + 9999n) / 10000n;
  const availableDepth = row.withdrawable;
  const quote = row.fill !== null && BigInt(row.fill.input) === policy.allocation ? row.fill : null;
  const thin = (availableDepth !== null && BigInt(availableDepth) < neededCash) ||
    (row.utilizationBps !== null && row.utilizationBps > policy.maxUtilizationBps) ||
    (row.kind === 'liquidity' && quote !== null && quote.slippageBps > policy.maxSlippageBps);
  if (thin) reasons.push('Observed cash, utilization or execution depth fails the allocation policy.');
  if (availableDepth === null) reasons.push('Executable liquidity has not been established.');
  if (row.kind === 'liquidity' && !quote) reasons.push('There is no quote for this allocation size.');
  const unsafe = !row.independentPricing || row.oracleReadable === false;
  if (unsafe) reasons.push('A fresh independent price has not been qualified.');
  if (!row.securityReviewed) reasons.push('Deployment-specific independent security review is outstanding.');
  const gross = row.kind !== 'lending' || row.sampledSupplyAprBps === null ? null :
    policy.allocation * BigInt(row.sampledSupplyAprBps) * BigInt(policy.horizonDays) / 3_650_000n;
  const net = unavailable || unsafe || gross === null || policy.executionCost === null ? null : gross - policy.executionCost;
  if (net === null) reasons.push(row.kind === 'lending'
    ? 'Net return requires a fresh market rate, independent pricing and complete execution costs.'
    : 'Net return requires measured position fees, an independently priced unwind and loss estimates.');
  if (net !== null && net <= 0n) reasons.push('Expected return does not cover configured execution costs.');
  const status: Eligibility = unavailable ? 'Unavailable'
    : thin ? 'Insufficient liquidity'
    : unsafe ? 'Unsafe pricing'
    : !row.securityReviewed ? 'Unverified security'
    : availableDepth === null || net === null ? 'Unavailable'
    : net <= 0n ? 'Negative expected net return'
    : 'Eligible for further review';
  return { status, reasons, requiredWithdrawalUSDC: neededCash.toString(),
    expectedNetUSDC: net?.toString() ?? null, productionEnabled:false as const };
}
