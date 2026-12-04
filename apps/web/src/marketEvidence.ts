import type { Opportunity } from '../../../packages/shared/src/discovery';

export const atomicValue = (value:unknown):value is string => typeof value==='string' && /^\d{1,78}$/.test(value);
const integer = (value:unknown):value is number => typeof value==='number' && Number.isSafeInteger(value) && value>=0;
const nullable = (check:(value:unknown)=>boolean,value:unknown) => value===null || check(value);
const address = (value:unknown) => typeof value==='string' && /^0x[\da-f]{40}$/i.test(value);

export function verifiedObservation(value:unknown):value is Opportunity {
  if (!value || typeof value!=='object') return false;
  const row=value as Opportunity;
  if (row.chainId!==99901 || !address(row.contract) || !atomicValue(row.block) || !atomicValue(row.fromBlock) ||
      !/^0x[\da-f]{64}$/i.test(row.blockHash) || !integer(row.timestamp) || row.timestamp>4_102_444_800 ||
      (row.kind!=='lending' && row.kind!=='liquidity') ||
      ![row.id,row.venue,row.market,row.source,row.liquidationRisk].every(field=>typeof field==='string') ||
      !nullable(value=>typeof value==='string',row.unavailableReason) || !nullable(address,row.owner) ||
      typeof row.independentPricing!=='boolean' || typeof row.securityReviewed!=='boolean' ||
      !nullable(value=>typeof value==='boolean',row.oracleReadable)) return false;
  if (![row.supplied,row.borrowed,row.withdrawable,row.activeLiquidity,row.volume,row.accruedInterest,row.realizedBadDebt,row.gasPriceWei]
    .every(value=>nullable(atomicValue,value)) ||
    ![row.utilizationBps,row.swaps,row.sampledSupplyAprBps].every(value=>nullable(integer,value)) ||
    (row.sampledBorrowAprBps!==undefined&&!nullable(integer,row.sampledBorrowAprBps)) ||
    (row.marketFeeBps!==undefined&&!nullable(value=>integer(value)&&value<=10_000,row.marketFeeBps))) return false;
  if (row.tokenBalances!==null && (!Array.isArray(row.tokenBalances) || row.tokenBalances.some(item=>!address(item?.token)||!atomicValue(item?.amount)))) return false;
  return row.fill===null || Boolean(row.fill && atomicValue(row.fill.input) && atomicValue(row.fill.output) &&
    integer(row.fill.slippageBps) && nullable(atomicValue,row.fill.gasUnits));
}

export function sourceLink(value:string) {
  try {
    const url=new URL(value);
    return url.protocol==='https:' && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}

export function formatObservationAge(timestamp:number,now:number) {
  if (timestamp>now) return 'Future timestamp';
  const minutes=Math.floor((now-timestamp)/60);
  if (minutes<1) return '<1 min ago';
  if (minutes<60) return minutes+' min ago';
  if (minutes<1440) return Math.floor(minutes/60)+' hr ago';
  return Math.floor(minutes/1440)+' d ago';
}
