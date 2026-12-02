import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatUnits } from 'viem';
import { classifyOpportunity, defaultDiscoveryPolicy, type Opportunity } from '../../../packages/shared/src/discovery';
import { LoadingSkeleton } from './design-system/components';

type Result = { opportunities:Opportunity[];
  policy:{allocation:string;withdrawalBufferBps:number;maxUtilizationBps:number;maxSlippageBps:number;
    horizonDays:number;maximumAgeSeconds:number;executionCost:string|null}; venues:{venue:string;status:string}[] };
const loopback = ['localhost','127.0.0.1'];
const localBrowser = loopback.includes(window.location.hostname);
const api = import.meta.env.VITE_DISCOVERY_API || (import.meta.env.DEV && localBrowser
  ? 'http://127.0.0.1:8788' : '');
const format = (value: string | null | undefined, decimals: number, unit='') =>
  typeof value==='string' && /^-?\d+$/.test(value) ? formatUnits(BigInt(value),decimals)+(unit?' '+unit:'') : 'Unavailable';
const percent = (value: number | null) => value===null?'Unavailable':(value/100).toFixed(2)+'%';

async function readDiscovery(path: string) {
  const endpoint=new URL(path,api);
  if (endpoint.protocol!=='https:' && !(localBrowser && endpoint.protocol==='http:' && loopback.includes(endpoint.hostname))) {
    throw Error('Untrusted discovery endpoint');
  }
  const response=await fetch(endpoint,{signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw Error('Discovery feed unavailable');
  return response.json();
}

function MarketHistory({market}:{market:Opportunity}) {
  const [open,setOpen]=useState(false);
  const history=useQuery({ queryKey:['discovery-history',api,market.venue],enabled:Boolean(api) && open,staleTime:60000,
    queryFn:async()=>{
      const data=await readDiscovery('/discovery/history?venue='+encodeURIComponent(market.venue));
      if (data.venue!==market.venue || !Array.isArray(data.samples)) throw Error('Discovery history unavailable');
      return data.samples as {block:string;observedAt:number;observations:Opportunity[]}[];
    },
  });
  const rows=history.data?.flatMap(sample=>{
    const observation=sample.observations.find(row=>row.id===market.id);
    return observation?[{block:sample.block,at:sample.observedAt,observation}]:[];
  });
  return <details onToggle={event=>setOpen(event.currentTarget.open)}><summary>Historical supply APR and market observations</summary>
    {open && (history.isPending?<LoadingSkeleton lines={2} label="Loading history" />:history.isError?<p role="status">History is unavailable.</p>:
      !rows?.length?<p>No historical samples for this market yet.</p>:<>
        <p>Market-level event windows can overlap. These samples do not measure personal vault earnings.</p>
        <ul>{rows.map(({block,at,observation})=><li key={block}>
          <time dateTime={new Date(at*1000).toISOString()}>{new Date(at*1000).toLocaleString()}</time> · Block {block}
          {' · APR '+percent(observation.sampledSupplyAprBps)+' · Cash '+format(observation.withdrawable,6,'USDC')}
          {' · Booked interest '+format(observation.accruedInterest,6,'USDC')+' · Bad debt '+format(observation.realizedBadDebt,6,'USDC')}
        </li>)}</ul></>)}
  </details>;
}

export function YieldDiscovery({riskOnly=false}:{riskOnly?:boolean}) {
  const [allocation,setAllocation]=useState('');
  const feed=useQuery({
    queryKey:['discovery',api],enabled:Boolean(api),refetchInterval:30000,staleTime:15000,
    queryFn:async()=>{
      const data=await readDiscovery('/discovery');
      if (data.chainId!==99901 || data.productionEnabled!==false || !Array.isArray(data.opportunities) ||
        !Array.isArray(data.venues)) throw Error('Discovery response unavailable');
      return data as Result;
    },
  });
  const configured=feed.data?.policy;
  const base=BigInt(configured?.allocation ?? defaultDiscoveryPolicy.allocation);
  const selected=allocation ? BigInt(allocation) : base;
  const policy={...defaultDiscoveryPolicy,...configured,allocation:selected,
    executionCost:selected===base && configured?.executionCost ? BigInt(configured.executionCost) : null};
  const now=Math.floor(Date.now()/1000);

  return <section className="panel discovery" aria-labelledby={riskOnly?'discovery-risk-title':'discovery-title'}>
    <div className="panel-title"><div><h2 id={riskOnly?'discovery-risk-title':'discovery-title'}>{riskOnly?'Strategy risk dashboard':'Market discovery'}</h2>
      <p>Screening for research on Elysium Mainnet. Production allocation stays disabled.</p></div>
      <span className="pill">Read-only evidence</span></div>
    <div role="status">{!api ? 'A scheduled discovery endpoint has not been configured for this build.' : feed.isPending ? 'Loading market evidence…' :
      feed.isError ? <>Live discovery is unavailable. <button className="text-button" onClick={()=>void feed.refetch()}>Retry discovery</button></> :
      !feed.data?.opportunities.length ? 'No scheduled samples are available yet.' :
        'Proposed allocation '+format(selected.toString(),6,'USDC')+'.'}</div>
    {!riskOnly && !!feed.data?.opportunities.length && <label>Compare allocation size{' '}
      <select value={allocation} onChange={event=>setAllocation(event.currentTarget.value)}>
        <option value="">Monitoring size ({format(base.toString(),6,'USDC')})</option>
        {[25,100,500,1000].filter(size=>BigInt(size)*1_000_000n!==base).map(size=>
          <option value={String(BigInt(size)*1_000_000n)} key={size}>{size} USDC</option>)}
      </select>
    </label>}
    {feed.data && <ul className="discovery-venues" aria-label="Discovery venue coverage">
      {feed.data.venues.map(v=><li key={v.venue}>{v.venue}<span>{v.status}</span></li>)}</ul>}
    {feed.data?.opportunities.map(m=>{
      const screen=classifyOpportunity(m,policy,now);
      return <details className="discovery-item" key={m.id}>
      <summary><span>{m.venue} · {m.market}</span><span className="pill">{screen.status}</span></summary>
      <p>Block {m.block} · {new Date(m.timestamp*1000).toISOString()}</p>
      <ul>{screen.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>
      {!riskOnly && <dl>
        {m.kind==='lending'? <>
          <dt>Supplied</dt><dd>{format(m.supplied,6,'USDC')}</dd><dt>Borrowed</dt><dd>{format(m.borrowed,6,'USDC')}</dd>
          <dt>Cash bound</dt><dd>{format(m.withdrawable,6,'USDC')}</dd><dt>Utilization</dt><dd>{percent(m.utilizationBps)}</dd>
          <dt>Indicative supply APR</dt><dd>{percent(m.sampledSupplyAprBps)}</dd>
          <dt>Borrow interest booked in window</dt><dd>{format(m.accruedInterest,6,'USDC')}</dd>
          <dt>Realized bad debt in window</dt><dd>{format(m.realizedBadDebt,6,'USDC')}</dd>
        </>:<>
          <dt>USDC trading volume in window</dt><dd>{format(m.volume,6,'USDC')}</dd><dt>Swaps</dt><dd>{m.swaps??'Unavailable'}</dd>
          <dt>In-range liquidity (raw)</dt><dd>{m.activeLiquidity??'Unavailable'}</dd>
          <dt>USDC quote size</dt><dd>{format(m.fill?.input,6,'USDC')}</dd>
          <dt>Indicative output</dt><dd>{format(m.fill?.output,18,'WHYPE')}</dd>
          <dt>Output deviation</dt><dd>{percent(m.fill?.slippageBps??null)}</dd>
          <dt>Swap simulation gas units</dt><dd>{m.fill?.gasUnits??'Unavailable'}</dd>
        </>}
        <dt>Required withdrawal liquidity</dt><dd>{format(screen.requiredWithdrawalUSDC,6,'USDC')}</dd>
        <dt>Estimated {policy.horizonDays}-day net return</dt><dd>{format(screen.expectedNetUSDC,6,'USDC')}</dd>
      </dl>}
      <dl><dt>{m.kind==='lending'?'Market oracle':'Pool observation'}</dt><dd>{m.oracleReadable===null?'Unavailable':m.oracleReadable?'Readable':'Unavailable'}</dd>
        {m.owner && <><dt>Market owner</dt><dd className="allow-wrap">{m.owner}</dd></>}
        <dt>Current RPC gas quote</dt><dd>{format(m.gasPriceWei,18,'HYPE per gas')}</dd></dl>
      <p>{m.liquidationRisk}</p><p>Events sampled from block {m.fromBlock}. Pool quotes can be partial fills. Independent pricing and unwind evidence determine eligibility.</p>
      <p>{m.kind==='lending' && m.venue==='Kinlend' ? 'Experimental USDC supply and redemption have been exercised on a Mainnet fork. Production approval is pending.' :
        m.kind==='liquidity' ? 'Position fees, impermanent loss, and rebalancing and reward conversion costs are unavailable.' : ''}</p>
      {!riskOnly && m.kind==='lending' && <MarketHistory market={m} />}
    </details>;})}
  </section>;
}
