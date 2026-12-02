import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatUnits } from 'viem';
import { classifyOpportunity, defaultDiscoveryPolicy, type DiscoveryPolicy, type Opportunity } from '../../../packages/shared/src/discovery';
import { marketAssetsFor, ProtocolIcon, TokenIcon } from './AssetIcons';
import { atomicValue, formatObservationAge, sourceLink, verifiedObservation } from './marketEvidence';
import { Dialog, Empty, Skeleton, Status, Value } from './Ui';

type Result = {opportunities:Opportunity[];policy:{allocation:string;withdrawalBufferBps:number;maxUtilizationBps:number;maxSlippageBps:number;
  horizonDays:number;maximumAgeSeconds:number;executionCost:string|null};venues:{venue:string;status:string}[]};
type Sample={block:string;observedAt:number;observation:Opportunity};
const loopback=['localhost','127.0.0.1'];
const localBrowser=loopback.includes(window.location.hostname);
const api=import.meta.env.VITE_DISCOVERY_API || (import.meta.env.DEV&&localBrowser?'http://127.0.0.1:8788':'');
const amount=(value:string|null|undefined,decimals=6,unit='USDC')=>atomicValue(value)?formatUnits(BigInt(value),decimals)+' '+unit:'Unavailable';
const percent=(value:number|null|undefined)=>typeof value==='number'?(value/100).toFixed(2)+'%':'Unavailable';
const kindLabel=(kind:Opportunity['kind'])=>kind==='lending'?'Lending':'Liquidity pool';
type Screening = ReturnType<typeof classifyOpportunity>;
function marketStatus(screen:Screening, market:Opportunity, stale:boolean) {
  if (stale || market.unavailableReason) return 'Unavailable';
  if (screen.status==='Insufficient liquidity' || screen.status==='Unsafe pricing' || screen.status==='Negative expected net return') return 'Unavailable';
  return 'Under review';
}

function MarketPair({market,tokens}:{market:Opportunity;tokens:ReturnType<typeof marketAssetsFor>}) {
  if (!tokens.length) return <span>{market.market}</span>;
  return <span className="market-pair">{tokens.map((token,index)=><span className="pair-token" key={token.address??'native'}>
    <TokenIcon chainId={market.chainId} address={token.address}/><span>{token.symbol}</span>
    {index<tokens.length-1&&<span aria-hidden="true" className="pair-divider">/</span>}
  </span>)}</span>;
}

async function readDiscovery(path:string) {
  const endpoint=new URL(path,api);
  if (endpoint.protocol!=='https:' && !(localBrowser&&endpoint.protocol==='http:'&&loopback.includes(endpoint.hostname))) throw Error('Untrusted discovery endpoint');
  const response=await fetch(endpoint,{signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw Error('Discovery feed unavailable');
  return response.json();
}

function MarketHistory({market}:{market:Opportunity}) {
  const [open,setOpen]=useState(false);
  const history=useQuery({queryKey:['discovery-history',api,market.venue,market.id,market.contract],enabled:Boolean(api)&&open,staleTime:60000,
    queryFn:async()=>{
      const data=await readDiscovery('/discovery/history?venue='+encodeURIComponent(market.venue));
      if (data.venue!==market.venue || !Array.isArray(data.samples)) throw Error('Discovery history unavailable');
      return data.samples.flatMap((sample:{block?:unknown;observedAt:number;observations?:unknown}):Sample[]=>{
        if (!sample || !atomicValue(sample.block)||!Number.isSafeInteger(sample.observedAt)||sample.observedAt<=0||
          sample.observedAt>Date.now()/1000+5||!Array.isArray(sample.observations)) return [];
        const observation=sample.observations.filter(verifiedObservation).find(row=>row.id===market.id &&
          row.contract.toLowerCase()===market.contract.toLowerCase() && row.block===sample.block);
        return observation?[{block:sample.block,observedAt:sample.observedAt,observation}]:[];
      });
    }});
  const samples=history.data;
  const series=samples?.slice().sort((a:Sample,b:Sample)=>a.observedAt-b.observedAt).map((row:Sample)=>({
    block:row.block,apr:row.observation.sampledSupplyAprBps===null?null:row.observation.sampledSupplyAprBps/100,
  })) ?? [];
  return <details onToggle={event=>setOpen(event.currentTarget.open)}><summary>Historical observations</summary>
    {open&&(history.isPending?<Skeleton label="Loading history…" rows={2}/>:
      history.isError?<Empty title="History is unavailable" error><button className="text-button" onClick={()=>void history.refetch()}>Retry history</button></Empty>:
      !samples?.length?<p>No stored observations for this market.</p>:<>
        <p>Market-level observations. Borrow-interest windows can overlap.</p>
        {series.filter((row:{apr:number|null})=>row.apr!==null).length>=2&&<div className="market-history-chart" aria-label="Historical indicative market APR">
          <ResponsiveContainer width="100%" height={144}><LineChart data={series} margin={{left:0,right:16,top:8,bottom:0}}>
            <XAxis dataKey="block" tick={{fontSize:11}} minTickGap={30}/><YAxis width={40} unit="%" tick={{fontSize:11}}/>
            <Tooltip contentStyle={{background:'var(--surface)',border:'1px solid var(--border)'}} labelFormatter={block=>'Block '+block}/>
            <Line dataKey="apr" name="Indicative APR (%)" stroke="var(--text)" strokeWidth={1.5} type="linear" connectNulls={false} isAnimationActive={false}/>
          </LineChart></ResponsiveContainer></div>}
        <ul className="market-history-list">{samples.map(({block,observedAt,observation}:Sample)=><li key={block}>
          <time dateTime={new Date(observedAt*1000).toISOString()}>{new Date(observedAt*1000).toLocaleString()}</time>
          <span>Block {block} · APR {percent(observation.sampledSupplyAprBps)} · Cash {amount(observation.withdrawable)}</span>
          <span>Borrow interest {amount(observation.accruedInterest)} · Bad debt {amount(observation.realizedBadDebt)}</span>
        </li>)}</ul></>)}
  </details>;
}

type SortKey='market'|'venue'|'cash'|'apr'|'age';
const columns:{key:SortKey;label:string;style:string}[]=[
  {key:'market',label:'Market',style:'market-name'},{key:'venue',label:'Protocol',style:'market-venue'},
  {key:'cash',label:'Market liquidity',style:'market-cash'},{key:'apr',label:'Indicative APR',style:'market-rate'},
  {key:'age',label:'Observed',style:'market-age'},
];
function sortValue(row:Opportunity,name:string,key:SortKey) {
  if (key==='market') return name;
  if (key==='venue') return row.venue;
  if (key==='cash') return row.withdrawable===null?null:BigInt(row.withdrawable);
  if (key==='apr') return row.sampledSupplyAprBps;
  return row.timestamp;
}

function useRowMotion(key:string) {
  const body=useRef<HTMLTableSectionElement>(null);
  const previous=useRef(new Map<string,number>());
  useLayoutEffect(()=>{
    const table=body.current;
    if (!table||window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const next=new Map<string,number>();
    for (const row of table.rows) {
      const id=row.dataset.marketId!;
      const top=row.offsetTop;
      const before=previous.current.get(id);
      next.set(id,top);
      if (!previous.current.size || before===top) continue;
      const delta=before===undefined?4:Math.max(-28,Math.min(28,before-top));
      row.animate([{transform:'translateY('+delta+'px)',opacity:before===undefined?.6:.78},{transform:'translateY(0)',opacity:1}],
        {duration:175,easing:'cubic-bezier(.22,.72,.27,1)'});
    }
    previous.current=next;
  },[key]);
  return body;
}

export function YieldDiscovery() {
  const id=useId();
  const [allocation,setAllocation]=useState('');
  const [search,setSearch]=useState('');
  const [category,setCategory]=useState('');
  const [eligibility,setEligibility]=useState('');
  const [activeMarket,setActiveMarket]=useState<string>();
  const [sort,setSort]=useState<{key:SortKey;ascending:boolean}>({key:'market',ascending:true});
  const feed=useQuery({queryKey:['discovery',api],enabled:Boolean(api),refetchInterval:30_000,staleTime:15_000,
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
  const configured=feed.data?.policy;
  const base=BigInt(configured?.allocation ?? defaultDiscoveryPolicy.allocation);
  const selected=allocation?BigInt(allocation):base;
  const policy={...defaultDiscoveryPolicy,...configured,allocation:selected,executionCost:selected===base&&configured?.executionCost?BigInt(configured.executionCost):null};
  const now=Math.floor(Date.now()/1000);
  const observations=(feed.data?.opportunities ?? []).map(m=>{
    const tokens=marketAssetsFor(m);
    const name=tokens.length?tokens.map(token=>token.symbol).join('/'):m.market;
    const screen=classifyOpportunity(m,policy,now);
    const stale=now-m.timestamp>policy.maximumAgeSeconds||m.timestamp>now;
    return {m,tokens,name,screen,stale,status:marketStatus(screen,m,stale)};
  });
  const statuses=[...new Set(observations.map(row=>row.status))].sort();
  const rows=observations.filter(({m,name,status})=>(m.venue+' '+name+' '+m.market).toLowerCase().includes(search.trim().toLowerCase()) &&
    (!category||m.kind===category)&&(!eligibility||status===eligibility)).sort((a,b)=>{
      const left=sortValue(a.m,a.name,sort.key),right=sortValue(b.m,b.name,sort.key);
      if (left===null||right===null) return left===right?0:left===null?1:-1;
      const order=typeof left==='string'&&typeof right==='string'?left.localeCompare(right):left<right?-1:left>right?1:0;
      return sort.ascending?order:-order;
    });
  const visibleColumns=columns.filter(column=>column.key!=='cash' || observations.some(row=>row.m.withdrawable!==null))
    .filter(column=>column.key!=='apr' || observations.some(row=>row.m.sampledSupplyAprBps!==null));
  const tableBody=useRowMotion(rows.map(row=>row.m.id).join('\n'));
  const detail=observations.find(row=>row.m.id===activeMarket);

  return <section className="discovery" aria-labelledby={id}>
    <div className="section-heading market-intro"><div><h2 id={id} className="sr-only">External market discovery</h2>
      <p>Observed liquidity and indicative rates from external protocols.</p></div><a className="text-button" href="#strategies">Strategy &amp; risk</a></div>
    {!api?<Empty title="Discovery endpoint unavailable"/>:feed.isPending?<Skeleton label="Loading market evidence…"/>:
      feed.isError?<Empty title="Live discovery is unavailable." error><button className="button secondary" onClick={()=>void feed.refetch()}>Retry discovery</button></Empty>:
      !observations.length?<Empty title="No verified market observations"/>:<>
        <div className="market-toolbar">
          <label className="input-with-icon"><Search aria-hidden="true"/><input aria-label="Search markets" placeholder="Search markets" value={search} onChange={event=>setSearch(event.target.value)}/></label>
          <select aria-label="Strategy category" value={category} onChange={event=>setCategory(event.target.value)}>
            <option value="">All categories</option><option value="lending">Lending</option><option value="liquidity">Liquidity pools</option></select>
          <select aria-label="Eligibility filter" value={eligibility} onChange={event=>setEligibility(event.target.value)}>
            <option value="">All eligibility</option>{statuses.map(status=><option key={status}>{status}</option>)}</select>
          <select aria-label="Compare allocation size" value={allocation} onChange={event=>setAllocation(event.currentTarget.value)}>
            <option value="">Screening size · {amount(base.toString())}</option>
            {[25,100,500,1000].filter(size=>BigInt(size)*1_000_000n!==base).map(size=><option key={size} value={String(BigInt(size)*1_000_000n)}>{size} USDC</option>)}
          </select>
        </div>
        {rows.length?<div className="table-frame"><table className="market-table"><thead><tr>
          {visibleColumns.map(({key,label,style})=><th key={key} className={style} scope="col" aria-sort={sort.key===key?(sort.ascending?'ascending':'descending'):undefined}>
            <button type="button" onClick={()=>setSort({key,ascending:sort.key===key?!sort.ascending:key==='market'||key==='venue'})}>
              {label}{sort.key===key&&(sort.ascending?<ArrowUp aria-hidden="true"/>:<ArrowDown aria-hidden="true"/>)}</button></th>)}
          <th scope="col" className="market-status">Eligibility</th></tr></thead>
          <tbody ref={tableBody}>{rows.map(({m,name,tokens,stale,status})=>{
            const observed=new Date(m.timestamp*1000);
            const age=formatObservationAge(m.timestamp,now);
            return <tr className="discovery-item" key={m.id} data-market-id={m.id}>
              <th scope="row" className="market-name"><button type="button" className="market-link" onClick={()=>setActiveMarket(m.id)} aria-haspopup="dialog" aria-label={name+' · '+m.venue}>
                <span><strong><MarketPair market={m} tokens={tokens}/></strong><small>{m.market.endsWith(' proprietary quotes')?'Proprietary quotes':kindLabel(m.kind)}</small>
                  <span className="mobile-details"><span className="asset-inline"><ProtocolIcon venue={m.venue} chainId={m.chainId}/>{m.venue}</span>
                    {m.withdrawable!==null&&<Value>{amount(m.withdrawable)}</Value>}</span></span>
              </button></th>
              <td className="market-venue"><span className="asset-inline"><ProtocolIcon venue={m.venue} chainId={m.chainId}/>{m.venue}</span></td>
              {visibleColumns.some(c=>c.key==='cash')&&<td className="market-cash value"><EvidenceValue text={amount(m.withdrawable)}/></td>}
              {visibleColumns.some(c=>c.key==='apr')&&<td className="market-rate value"><EvidenceValue text={percent(m.sampledSupplyAprBps)}/></td>}
              <td className="market-age"><time title={observed.toLocaleString()} dateTime={observed.toISOString()}>{age}</time>{stale&&<span className="stale-label">Stale</span>}</td>
              <td className="market-status"><Status>{status}</Status>
                <time className="mobile-age" title={observed.toLocaleString()} dateTime={observed.toISOString()}>{stale?'Stale · ':''}{age}</time></td>
            </tr>;
          })}</tbody></table></div>:<Empty title="No matching markets"><button className="button secondary" onClick={()=>{setSearch('');setCategory('');setEligibility('');}}>Clear filters</button></Empty>}
        <div className="market-footer"><span>{rows.length} of {observations.length} markets</span>
          <span role="status">Screening size: {amount(selected.toString())}</span></div>
      </>}
    {Boolean(feed.data?.venues.length)&&<details className="venue-disclosure"><summary>Monitored protocols <span>{feed.data!.venues.length} venues</span></summary>
      <ul className="discovery-venues" aria-label="Discovery venue coverage">{feed.data!.venues.map(v=><li key={v.venue}>
        <span className="asset-inline"><ProtocolIcon venue={v.venue} chainId={99901}/>{v.venue}</span><span>{v.status}</span></li>)}</ul></details>}
    {detail&&<MarketDetails {...detail} policy={policy} onClose={()=>setActiveMarket(undefined)}/>}
  </section>;
}

function EvidenceValue({text}:{text:string}) {
  return text==='Unavailable'?<span className="missing-value" title="Unavailable"><span aria-hidden="true">—</span><span className="sr-only">Unavailable</span></span>:<Value>{text}</Value>;
}

function MarketDetails({m,name,tokens,screen,status,policy,onClose}:{m:Opportunity;name:string;tokens:ReturnType<typeof marketAssetsFor>;
  screen:Screening;status:string;policy:DiscoveryPolicy;onClose:()=>void}) {
  const source=sourceLink(m.source);
  const thresholds=[
    m.withdrawable!==null&&BigInt(m.withdrawable)<BigInt(screen.requiredWithdrawalUSDC)&&
      `Observed withdrawal cash is below ${amount(screen.requiredWithdrawalUSDC)} for this screening size.`,
    m.utilizationBps!==null&&m.utilizationBps>policy.maxUtilizationBps&&`Observed utilization exceeds ${percent(policy.maxUtilizationBps)}.`,
    m.kind==='liquidity'&&m.fill?.input===policy.allocation.toString()&&m.fill.slippageBps>policy.maxSlippageBps&&
      `The quote exceeds the ${percent(policy.maxSlippageBps)} maximum output deviation.`,
  ].filter((reason):reason is string=>typeof reason==='string');
  return <Dialog title={m.venue+' · '+name} kind="detail-drawer" onClose={onClose}>
    <div className="detail-heading">
      <Status>{status}</Status>
      <div className="asset-inline detail-assets"><span className="asset-inline"><ProtocolIcon venue={m.venue} chainId={m.chainId}/>{m.venue}</span>
        {tokens.length>0&&<MarketPair market={m} tokens={tokens}/>}</div>
      {m.market!==name&&<small>Feed label: {m.market}</small>}
      <p>Mainnet vault allocation is closed. These figures describe the external market.</p>
      <p>{kindLabel(m.kind)} · Block <code>{m.block}</code><br/>{new Date(m.timestamp*1000).toLocaleString()}</p>
      {source&&<a className="text-button" href={source} target="_blank" rel="noreferrer">Deployment and data source</a>}
    </div>
    <h3>Eligibility evidence</h3><p className="screen-outcome">Screening result <strong>{screen.status}</strong></p>
    <ul className="risk-reasons">{[...thresholds,...screen.reasons].map(reason=><li key={reason}>{reason}</li>)}</ul>
    <dl>{m.kind==='lending'?<>
      <dt>Market supplied</dt><dd>{amount(m.supplied)}</dd><dt>Market borrowed</dt><dd>{amount(m.borrowed)}</dd>
      <dt>Available liquidity observed</dt><dd>{amount(m.withdrawable)}</dd><dt>Utilization</dt><dd>{percent(m.utilizationBps)}</dd>
      <dt>Indicative supply APR</dt><dd>{percent(m.sampledSupplyAprBps)}</dd>
      <dt>Borrow interest in window</dt><dd>{amount(m.accruedInterest)}</dd><dt>Bad debt in window</dt><dd>{amount(m.realizedBadDebt)}</dd>
    </>:<>
      <dt>USDC trading volume in window</dt><dd>{amount(m.volume)}</dd><dt>Swap count in window</dt><dd>{m.swaps??'Unavailable'}</dd>
      {m.fill&&<><dt>Simulated USDC quote size</dt><dd>{amount(m.fill.input)}</dd><dt>Indicative output</dt><dd>{amount(m.fill.output,18,'WHYPE')}</dd>
        <dt>Output deviation</dt><dd>{percent(m.fill.slippageBps)}</dd><dt>Simulation gas units</dt><dd>{m.fill.gasUnits??'Unavailable'}</dd></>}
    </>}
      <dt>Required withdrawal liquidity</dt><dd>{amount(screen.requiredWithdrawalUSDC)}</dd>
      <dt>Estimated {policy.horizonDays}-day net return</dt><dd>{screen.expectedNetUSDC?.startsWith('-')?'-'+amount(screen.expectedNetUSDC.slice(1)):amount(screen.expectedNetUSDC)}</dd>
      <dt>RPC gas quote at observation</dt><dd className="asset-inline detail-value"><TokenIcon chainId={m.chainId} address={null}/>{amount(m.gasPriceWei,18,'HYPE per gas')}</dd>
    </dl>
    <p>{m.liquidationRisk} Events sampled from block {m.fromBlock}.</p>
    {m.kind==='lending'&&<MarketHistory market={m}/>}
  </Dialog>;
}
