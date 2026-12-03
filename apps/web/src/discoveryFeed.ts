import { useQuery } from '@tanstack/react-query';
import type { Opportunity } from '../../../packages/shared/src/discovery';
import { atomicValue, verifiedObservation } from './marketEvidence';

type Result = {opportunities:Opportunity[];policy:{allocation:string;withdrawalBufferBps:number;maxUtilizationBps:number;maxSlippageBps:number;
  horizonDays:number;maximumAgeSeconds:number;executionCost:string|null};venues:{venue:string;status:string}[]};
const loopback=['localhost','127.0.0.1'];
const localBrowser=loopback.includes(window.location.hostname);
export const discoveryApi=import.meta.env.VITE_DISCOVERY_API || (import.meta.env.DEV&&localBrowser?'http://127.0.0.1:8788':'');

export async function readDiscovery(path:string) {
  const endpoint=new URL(path,discoveryApi);
  if (endpoint.protocol!=='https:' && !(localBrowser&&endpoint.protocol==='http:'&&loopback.includes(endpoint.hostname))) throw Error('Untrusted discovery endpoint');
  const response=await fetch(endpoint,{signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw Error('Discovery feed unavailable');
  return response.json();
}

export function useDiscoveryFeed() {
  return useQuery({queryKey:['discovery',discoveryApi],enabled:Boolean(discoveryApi),refetchInterval:30_000,staleTime:15_000,
    queryFn:async():Promise<Result>=>{
      const data=await readDiscovery('/discovery');
      if (data.chainId!==99901 || data.productionEnabled!==false || !Array.isArray(data.opportunities) || !Array.isArray(data.venues) ||
        !atomicValue(data.policy?.allocation)) throw Error('Discovery response unavailable');
      const policy=data.policy as Result['policy'];
      if (![policy.withdrawalBufferBps,policy.maxUtilizationBps,policy.maxSlippageBps,policy.horizonDays,policy.maximumAgeSeconds].every(value=>Number.isSafeInteger(value)&&value>0) ||
        (policy.executionCost!==null&&!atomicValue(policy.executionCost))) throw Error('Discovery policy is unavailable');
      const opportunities=data.opportunities.filter(verifiedObservation);
      if (data.opportunities.length&&!opportunities.length) throw Error('No verified observations');
      return {opportunities,policy,venues:data.venues.filter((venue:{venue?:unknown;status?:unknown}|null)=>typeof venue?.venue==='string'&&typeof venue.status==='string')};
    }});
}
