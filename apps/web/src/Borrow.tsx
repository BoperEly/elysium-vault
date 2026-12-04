import { useState } from 'react';
import { Search } from 'lucide-react';
import { encodeAbiParameters, formatUnits, keccak256, parseAbiParameters, type Address } from 'viem';
import type { Opportunity } from '../../../packages/shared/src/discovery';
import evidence from '../../../deployments/kinlend-evidence.json';
import { marketAssetsFor, TokenIcon } from './AssetIcons';
import { discoveryApi, useDiscoveryFeed } from './discoveryFeed';
import { sourceLink } from './marketEvidence';
import { Dialog, Empty, Skeleton, Status } from './Ui';

const paramsAbi=parseAbiParameters('address, address, address, address, uint256');
const pinnedMarkets=new Map(evidence.markets.filter(({id,params})=>keccak256(encodeAbiParameters(paramsAbi,[
  params.loanToken.toLowerCase() as Address,params.collateralToken.toLowerCase() as Address,
  params.oracle.toLowerCase() as Address,params.irm.toLowerCase() as Address,BigInt(params.lltv),
]))===id).map(market=>['Kinlend/'+market.id,market]));
const snapshotDate=new Intl.DateTimeFormat('en',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(evidence.timestamp));
const percent=(bps:bigint)=>formatUnits(bps,2)+'%';

function borrowMarket(row:Opportunity,maximumAge:number,now:number) {
  if (row.chainId!==evidence.chainId||row.kind!=='lending'||row.venue!=='Kinlend'||row.contract.toLowerCase()!==evidence.core.address.toLowerCase()) return [];
  const [collateral,loan]=marketAssetsFor(row);
  const pinned=pinnedMarkets.get(row.id);
  if (!pinned||!collateral?.address||!loan?.address||
    collateral.address.toLowerCase()!==pinned.params.collateralToken.toLowerCase()||loan.address.toLowerCase()!==pinned.params.loanToken.toLowerCase()) return [];
  const current=row.timestamp<=now&&now-row.timestamp<=maximumAge&&!row.unavailableReason;
  const available=current&&row.withdrawable!==null?BigInt(row.withdrawable):null;
  const liquidity=available===null?'—':formatUnits(available,loan.decimals)+' '+loan.symbol;
  const rate=pinned.borrowRatePerSecondWad;
  const observedApr=current&&typeof row.sampledBorrowAprBps==='number'?percent(BigInt(row.sampledBorrowAprBps)):null;
  const pastApr=rate===null?null:percent((BigInt(rate)*31_536_000n*10_000n+500_000_000_000_000_000n)/1_000_000_000_000_000_000n);
  const apr=observedApr??pastApr;
  const aprLabel=observedApr?'Observed':pastApr?'Historical':'';
  return [{row,collateral,loan,pinned,available,liquidity,apr,aprLabel,current,lltv:formatUnits(BigInt(pinned.params.lltv),16)+'%'}];
}

type BorrowMarket=ReturnType<typeof borrowMarket>[number];

function Asset({token}:{token:BorrowMarket['loan']}) {
  return <span className="pair-token"><TokenIcon chainId={token.chainId} address={token.address}/><span title={token.name}>{token.symbol}</span></span>;
}

function BorrowDetails({market,catalog,onClose}:{market:BorrowMarket;catalog:boolean;onClose:()=>void}) {
  const {row,collateral,loan,pinned}=market;
  const source=sourceLink(row.source);
  return <Dialog kind="detail-drawer" title={`${collateral.symbol} / ${loan.symbol}`} onClose={onClose}>
    <div className="market-pair"><Asset token={collateral}/><span aria-hidden="true">/</span><Asset token={loan}/></div>
    <p className="notice">External market. Borrowing through Erolend is unavailable.</p>
    <dl className="detail-grid">
      <dt>Collateral</dt><dd>{collateral.name}</dd><dt>Borrow asset</dt><dd>{loan.name}</dd>
      <dt>Underlying protocol</dt><dd>Kinlend</dd><dt>Observed liquidity</dt><dd>{market.liquidity}</dd>
      <dt>Borrow APR</dt><dd>{market.apr?`${market.apr} · ${market.aprLabel==='Historical'?snapshotDate:market.aprLabel}`:'Unavailable'}</dd>
      <dt>Protocol share of interest</dt><dd>{market.current&&typeof row.marketFeeBps==='number'?percent(BigInt(row.marketFeeBps)):'Unavailable'}</dd>
      <dt>Liquidation LTV</dt><dd>{market.lltv}</dd><dt>Observed utilization</dt><dd>{market.current&&row.utilizationBps!==null?percent(BigInt(row.utilizationBps)):'—'}</dd>
      {!catalog&&<><dt>Independent pricing</dt><dd>Not qualified</dd><dt>Market oracle</dt><dd><code>{pinned.params.oracle}</code></dd>
        <dt>Market ID</dt><dd><code>{pinned.id}</code></dd></>}
    </dl>
    {!market.current&&<p>Current liquidity and utilization are unavailable because the latest observation could not be verified as fresh.</p>}
    <p>Borrow APR is an annualized model rate from a market observation and can change. A market may liquidate collateral when debt reaches its liquidation threshold.</p>
    <p>{row.liquidationRisk}</p>
    <p>Personal vault assets are separate from these markets. Erolend does not route collateral or borrow assets.</p>
    <div className="action-strip">{source&&<a className="text-button" href={source} target="_blank" rel="noreferrer">Deployment source</a>}
      <a className="text-button" href="/docs/collateral-and-liquidation" onClick={onClose}>Collateral and liquidation</a></div>
  </Dialog>;
}

export function Borrow({catalog=false}:{catalog?:boolean}) {
  const [query,setQuery]=useState('');
  const [liquidOnly,setLiquidOnly]=useState(false);
  const [selected,setSelected]=useState<string>();
  const [sort,setSort]=useState('listed');
  const feed=useDiscoveryFeed();
  const now=Math.floor(Date.now()/1000);
  const data=feed.isError?undefined:feed.data;
  const markets=data?data.opportunities.flatMap(row=>borrowMarket(row,data.policy.maximumAgeSeconds,now)):[];
  const displayed=markets.filter(({collateral,loan,available})=>query.trim().toLowerCase().split(/\s+/).every(word=>
    (collateral.symbol+' '+collateral.name+' '+loan.symbol+' '+loan.name+' Kinlend').toLowerCase().includes(word))&&
    (!liquidOnly||(available!==null&&available>0n)));
  if (sort==='asset') displayed.sort((a,b)=>a.collateral.symbol.localeCompare(b.collateral.symbol));
  if (sort==='liquidity') displayed.sort((a,b)=>a.available===b.available?0:(a.available??-1n)>(b.available??-1n)?-1:1);
  if (sort==='apr') displayed.sort((a,b)=>(b.apr===null?-1:Number.parseFloat(b.apr))-(a.apr===null?-1:Number.parseFloat(a.apr)));
  const market=markets.find(({row})=>row.id===selected);
  return <section className="borrow-content" aria-label={catalog?'External borrow markets':'Borrow markets'}>
    {catalog?<div className="section-heading market-intro"><div><h2>External lending markets</h2><p>Kinlend market data for comparison. Borrowing through Erolend is unavailable.</p></div></div>:<>
      <p className="notice" role="note">Borrowing requires independent pricing review. Mainnet collateral and repayment actions require a separate release.</p>
      <a className="text-button" href="/portfolio">View your positions</a></>}
    <div className="market-toolbar borrow-toolbar">
      <label className="input-with-icon"><Search aria-hidden="true"/><input type="search" aria-label="Search borrow markets" placeholder="Search assets" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <label className="check"><input type="checkbox" checked={liquidOnly} onChange={event=>setLiquidOnly(event.target.checked)}/> With observed liquidity</label>
      {catalog&&<select aria-label="Sort borrow markets" value={sort} onChange={event=>setSort(event.target.value)}>
        <option value="listed">Listed order</option><option value="asset">Collateral name</option><option value="liquidity">Highest liquidity</option><option value="apr">Highest APR</option>
      </select>}
    </div>
    {feed.isLoading?<Skeleton label="Loading borrowing markets…"/>:!discoveryApi||feed.isError?<Empty title="Borrow markets are unavailable" error>
      {discoveryApi&&<button className="text-button" type="button" onClick={()=>void feed.refetch()}>Retry</button>}
    </Empty>:displayed.length===0?<Empty title="No matching borrow markets"/>:
      <div className="table-frame"><table className="borrow-table" aria-label="Verified borrow markets">
        <thead><tr><th scope="col">Collateral</th><th scope="col" className="borrow-loan">Borrow asset</th><th scope="col">Available liquidity</th>
          <th scope="col" className="borrow-apr">Borrow APR</th><th scope="col" title="Liquidation loan-to-value">LLTV</th><th scope="col" className="borrow-status">Market status</th><th scope="col" aria-label="Market details"/></tr></thead>
        <tbody>{displayed.map(item=><tr key={item.row.id}>
          <th scope="row"><Asset token={item.collateral}/><small className="borrow-mobile-loan">Borrow {item.loan.symbol}{catalog&&<><br/>APR {item.apr??'—'}</>}</small></th><td className="borrow-loan"><Asset token={item.loan}/></td>
          <td className="borrow-liquidity">{item.liquidity}</td><td className="borrow-apr">{item.apr??'—'} {item.aprLabel&&<small>{item.aprLabel}</small>}</td><td>{item.lltv}</td>
          <td className="borrow-status"><Status>{item.available===null?'Data unavailable':item.available>0n?'Liquidity observed':'No liquidity'}</Status></td>
          <td><button type="button" className="text-button" aria-label={`Details for ${item.collateral.symbol} / ${item.loan.symbol}`} onClick={()=>setSelected(item.row.id)}>Details</button></td>
        </tr>)}</tbody>
      </table></div>}
    {markets.length>0&&<p className="market-footer">Liquidity comes from external markets. Historical rates use the {snapshotDate} observation. A dash indicates unavailable data.</p>}
    {market&&<BorrowDetails market={market} catalog={catalog} onClose={()=>setSelected(undefined)}/>}
  </section>;
}
