import { isAddressEqual, type Address, type Hex } from 'viem';

type Pair = { chainId:number; base:Address; quote:Address };
type VerifiedObservation = Pair & {
  price:bigint; confidence:bigint; depthInQuoteUnits:bigint; observedAt:number;
};
type PriceSource = {
  authority: Hex;
  independenceGroup: Hex;
  // An adapter must authenticate the source and normalize to the protocol's 1e36 atomic-unit ratio.
  verify: (evidence:Hex, pair:Pair) => Promise<VerifiedObservation>;
};
type Policy = {
  pair:Pair; maximumAgeSeconds:number; maximumConfidenceBps:number; maximumDeviationBps:number;
  minimumDepthInQuoteUnits:bigint; protocolIndependenceGroup:Hex;
};
const samePair = (a:Pair,b:Pair) => a.chainId===b.chainId && isAddressEqual(a.base,b.base) && isAddressEqual(a.quote,b.quote);
const within = (value:bigint,reference:bigint,bps:number) =>
  (value>reference?value-reference:reference-value)*10_000n<=reference*BigInt(bps);
const ratio = (value:number) => Number.isInteger(value)&&value>0&&value<10_000;

// Off-chain review aid. Mainnet authorization never consumes this result.
export async function assessKinlendIndependentPrice(policy:Policy, protocol:VerifiedObservation,
  sources:readonly {source:PriceSource; evidence:Hex}[], now=Math.floor(Date.now()/1000)) {
  if (policy.pair.chainId!==99901 || sources.length<2 || !samePair(policy.pair,protocol) || protocol.price<=0n ||
    !Number.isSafeInteger(now) || !Number.isSafeInteger(policy.maximumAgeSeconds) || policy.maximumAgeSeconds<=0 ||
    !Number.isSafeInteger(protocol.observedAt) || protocol.observedAt>now || now-protocol.observedAt>policy.maximumAgeSeconds ||
    policy.minimumDepthInQuoteUnits<=0n || !ratio(policy.maximumConfidenceBps) || !ratio(policy.maximumDeviationBps)) return false;
  const groups=new Set([policy.protocolIndependenceGroup.toLowerCase()]);
  const authorities=new Set<string>();
  const observations:VerifiedObservation[]=[];
  for (const {source,evidence} of sources) {
    const group=source.independenceGroup.toLowerCase();
    const authority=source.authority.toLowerCase();
    if (groups.has(group)||authorities.has(authority)) return false;
    groups.add(group);
    authorities.add(authority);
    try {
      const quote=await source.verify(evidence,policy.pair);
      if (!samePair(quote,policy.pair) || quote.price<=0n || !Number.isSafeInteger(quote.observedAt) || quote.observedAt>now ||
        now-quote.observedAt>policy.maximumAgeSeconds || quote.depthInQuoteUnits<policy.minimumDepthInQuoteUnits ||
        quote.confidence<0n || quote.confidence*10_000n>quote.price*BigInt(policy.maximumConfidenceBps) ||
        !within(quote.price,protocol.price,policy.maximumDeviationBps) ||
        observations.some(other=>!within(quote.price,other.price,policy.maximumDeviationBps)||
          !within(other.price,quote.price,policy.maximumDeviationBps))) return false;
      observations.push(quote);
    } catch {
      return false;
    }
  }
  return true;
}
