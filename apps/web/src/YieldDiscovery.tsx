import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronRight, CircleDollarSign, Landmark, Search, SlidersHorizontal } from 'lucide-react';
import { formatUnits } from 'viem';
import { classifyOpportunity, defaultDiscoveryPolicy, type Opportunity } from '../../../packages/shared/src/discovery';
import { Dialog, Empty, Skeleton, Status } from './Ui';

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
    {open && (history.isPending?<p role="status">Loading history…</p>:history.isError?<p role="status">History is unavailable.</p>:
      !rows?.length?<p>No historical samples for this market yet.</p>:<>
        <p>Market-level event windows can overlap. These samples do not measure personal vault earnings.</p>
        <ul className="market-history-list">{rows.map(({block,at,observation})=><li key={block}>
          <time dateTime={new Date(at*1000).toISOString()}>{new Date(at*1000).toLocaleString()}</time>
          <span>Block {block} · APR {percent(observation.sampledSupplyAprBps)} · Cash {format(observation.withdrawable,6,'USDC')}</span>
          <span>Booked interest {format(observation.accruedInterest,6,'USDC')} · Bad debt {format(observation.realizedBadDebt,6,'USDC')}</span>
        </li>)}</ul></>)}
  </details>;
}

type SortKey = 'market'|'cash'|'apr'|'age';
const sortColumns: {key:SortKey;label:string;className:string}[] = [
  {key:'market',label:'Market',className:'market-name'},{key:'cash',label:'Available liquidity',className:'market-cash'},
  {key:'apr',label:'Indicative APR',className:'market-rate'},{key:'age',label:'Observed',className:'market-age'},
];
const kindLabel = (kind:Opportunity['kind']) => kind==='lending'?'Lending':'Liquidity pool';
const marketValue = (row:Opportunity,key:SortKey) => {
  if (key==='market') return row.venue+' '+row.market;
  if (key==='cash') return row.withdrawable===null?null:BigInt(row.withdrawable);
  if (key==='apr') return row.sampledSupplyAprBps;
  return row.timestamp;
};
const marketTone = (status:string) => status==='Eligible for further review'?'good':status==='Unavailable'?'neutral':'warn';

export function YieldDiscovery({riskOnly=false,compact=false}:{riskOnly?:boolean;compact?:boolean}) {
  const headingId=useId();
  const [allocation,setAllocation]=useState('');
  const [search,setSearch]=useState('');
  const [category,setCategory]=useState('');
  const [eligibility,setEligibility]=useState('');
  const [sort,setSort]=useState<{key:SortKey;ascending:boolean}>(compact?{key:'cash',ascending:false}:{key:'market',ascending:true});
  const [activeMarket,setActiveMarket]=useState<string>();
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

  const opportunities=(feed.data?.opportunities ?? []).map(m=>({m,screen:classifyOpportunity(m,policy,now)}));
  const statuses=[...new Set(opportunities.map(row=>row.screen.status))].sort();
  const rows=opportunities.filter(({m,screen})=>
    (m.venue+' '+m.market).toLowerCase().includes(search.trim().toLowerCase()) && (!category || m.kind===category) &&
    (!eligibility || screen.status===eligibility)).sort(({m:a},{m:b})=>{
    const left=marketValue(a,sort.key),right=marketValue(b,sort.key);
    if (left===null || right===null) return left===right?0:left===null?1:-1;
    const order=typeof left==='string' && typeof right==='string'?left.localeCompare(right):left<right?-1:left>right?1:0;
    return sort.ascending?order:-order;
  });
  const detail=opportunities.find(row=>row.m.id===activeMarket);

  return <section className={'discovery'+(compact?' compact-discovery':'')} aria-labelledby={headingId}>
    <div className="section-heading"><div><h2 id={headingId}>{riskOnly?'Strategy risk dashboard':'Market discovery'}</h2>
      <p>{riskOnly?'Review pricing, liquidity and security evidence.':'Compare observed lending and liquidity markets on Elysium.'}</p></div>
      <Status tone="accent">Read-only evidence</Status></div>
    {!api ? <Empty title="Discovery endpoint unavailable">This build has no scheduled discovery endpoint.</Empty> : feed.isPending ?
      <Skeleton label="Loading market evidence…" /> : feed.isError ? <Empty title="Live discovery is unavailable." error>
        <button className="button secondary" onClick={()=>void feed.refetch()}>Retry discovery</button></Empty> :
      !opportunities.length ? <Empty title="No scheduled samples yet">Observations appear after the next successful scan.</Empty> : <>
        {!compact && <div className="market-toolbar">
          <label className="input-with-icon"><Search aria-hidden="true"/><input aria-label="Search markets" placeholder="Search markets…" value={search}
            onChange={event=>setSearch(event.target.value)}/></label>
          <select aria-label="Strategy category" value={category} onChange={event=>setCategory(event.target.value)}>
            <option value="">All categories</option><option value="lending">Lending</option><option value="liquidity">Liquidity pools</option></select>
          <select aria-label="Eligibility filter" value={eligibility} onChange={event=>setEligibility(event.target.value)}>
            <option value="">All eligibility</option>{statuses.map(status=><option key={status}>{status}</option>)}</select>
          {!riskOnly && <label className="allocation-filter" title="Compare allocation size"><SlidersHorizontal aria-hidden="true"/>
            <select aria-label="Compare allocation size" value={allocation} onChange={event=>setAllocation(event.currentTarget.value)}>
              <option value="">{format(base.toString(),6,'USDC')} allocation</option>
              {[25,100,500,1000].filter(size=>BigInt(size)*1_000_000n!==base).map(size=>
                <option value={String(BigInt(size)*1_000_000n)} key={size}>{size} USDC</option>)}
            </select></label>}
        </div>}
        {rows.length ? <div className="table-frame"><table className="market-table">
          <thead><tr>{sortColumns.map(({key,label,className})=>{
            const SortIcon=key!==sort.key?ArrowDownUp:sort.ascending?ArrowUp:ArrowDown;
            return <th key={key} className={className} scope="col" aria-sort={sort.key===key?(sort.ascending?'ascending':'descending'):undefined}>
              <button type="button" onClick={()=>setSort({key,ascending:sort.key===key?!sort.ascending:key==='market'})}>{label}<SortIcon aria-hidden="true"/></button></th>;
          })}<th scope="col" className="market-status">Eligibility</th></tr></thead>
          <tbody>{(compact?rows.slice(0,5):rows).map(({m,screen})=>{
            const MarketIcon=m.kind==='lending'?Landmark:CircleDollarSign;
            const age=Math.max(0,Math.floor((now-m.timestamp)/60));
            const observed=new Date(m.timestamp*1000);
            return <tr className="discovery-item" key={m.id}>
              <th scope="row" className="market-name"><button type="button" className="market-link" onClick={()=>setActiveMarket(m.id)} aria-haspopup="dialog">
                <span className={'protocol-icon '+m.kind}><MarketIcon aria-hidden="true"/></span>
                <span><strong>{m.market}</strong><small>{m.venue} <span className="desktop-kind">· {kindLabel(m.kind)}</span></small>
                  {m.withdrawable!==null && <small className="mobile-market-cash" aria-label="Available liquidity">{format(m.withdrawable,6,'USDC')}</small>}
                </span><ChevronRight aria-hidden="true" />
              </button></th>
              <td className="market-cash value" title={format(m.withdrawable,6,'USDC')}>{m.withdrawable===null?'—':format(m.withdrawable,6,'USDC')}</td>
              <td className="market-rate value">{m.sampledSupplyAprBps===null?'—':percent(m.sampledSupplyAprBps)}</td>
              <td className="market-age"><time dateTime={observed.toISOString()} title={observed.toLocaleString()}>{age>1440?Math.floor(age/1440)+'d ago':age>=60?Math.floor(age/60)+'h ago':age+'m ago'}</time></td>
              <td className="market-status"><Status tone={marketTone(screen.status)}>{screen.status}</Status></td>
            </tr>;
          })}</tbody>
        </table></div> : <Empty title="No matching markets"><button className="button secondary" onClick={()=>{setSearch('');setCategory('');setEligibility('');}}>Clear filters</button></Empty>}
        <div className="market-footer"><span>{compact?Math.min(rows.length,5):rows.length} of {opportunities.length} markets</span>
          {compact?<a className="text-button" href="#markets">View market explorer <ChevronRight aria-hidden="true"/></a>:
            <span role="status">Proposed allocation {format(selected.toString(),6,'USDC')}.</span>}</div>
      </>}
    {!compact && feed.data && <details className="venue-disclosure"><summary>Discovery venue coverage <span>{feed.data.venues.length} venues</span></summary>
      <ul className="discovery-venues" aria-label="Discovery venue coverage">
        {feed.data.venues.map(v=><li key={v.venue}>{v.venue}<span>{v.status}</span></li>)}</ul></details>}
    {detail && <MarketDetails {...detail} riskOnly={riskOnly} horizonDays={policy.horizonDays} onClose={()=>setActiveMarket(undefined)}/>}
  </section>;
}

function MarketDetails({ m, screen, riskOnly, horizonDays, onClose }: {
  m:Opportunity;screen:ReturnType<typeof classifyOpportunity>;riskOnly:boolean;horizonDays:number;onClose:()=>void;
}) {
  return <Dialog title={m.venue+' · '+m.market} kind="detail-drawer" onClose={onClose}>
    <div className="detail-heading"><Status tone={marketTone(screen.status)}>{screen.status}</Status>
      <p>{kindLabel(m.kind)} · Block <code>{m.block}</code> · {new Date(m.timestamp*1000).toLocaleString()}</p></div>
    <h3>Eligibility evidence</h3><ul className="risk-reasons">{screen.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>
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
        <dt>Estimated {horizonDays}-day net return</dt><dd>{format(screen.expectedNetUSDC,6,'USDC')}</dd>
      </dl>}
      <dl><dt>{m.kind==='lending'?'Market oracle':'Pool observation'}</dt><dd>{m.oracleReadable===null?'Unavailable':m.oracleReadable?'Readable':'Unavailable'}</dd>
        {m.owner && <><dt>Market owner</dt><dd className="allow-wrap">{m.owner}</dd></>}
        <dt>Current RPC gas quote</dt><dd>{format(m.gasPriceWei,18,'HYPE per gas')}</dd></dl>
      <p>{m.liquidationRisk}</p><p>Events sampled from block {m.fromBlock}. Pool quotes can be partial fills. Independent pricing and unwind evidence determine eligibility.</p>
      <p>{m.kind==='lending' && m.venue==='Kinlend' ? 'Experimental USDC supply and redemption have been exercised on a Mainnet fork. Production approval is pending.' :
        m.kind==='liquidity' ? 'Position fees, impermanent loss, and rebalancing and reward conversion costs are unavailable.' : ''}</p>
      {!riskOnly && m.kind==='lending' && <MarketHistory market={m} />}
  </Dialog>;
}
