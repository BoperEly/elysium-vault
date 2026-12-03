import { useState, type ReactNode } from 'react';
import { ImageOff } from 'lucide-react';
import branding from './asset-branding.json';
import evidence from './verified-assets.json';
import type { Opportunity } from '../../../packages/shared/src/discovery';

type BrandAsset = {path:string|null;source:string;terms:string;attribution:string;representation?:string;wordmark?:boolean;identificationColor?:string};
type Identity = {name:string;symbol:string;chainId:number;address:string|null;decimals:number};
const chain=99901;
const nativeAddress='0x0000000000000000000000000000000000000000';
const tokenKey=(chainId:number,address:string|null)=>chainId+':'+(address?.toLowerCase()??'native');
const icons=new Map<string,BrandAsset>(Object.entries(branding.tokens));
const venues=new Map<string,BrandAsset>(Object.entries(branding.protocols));
const marketAssets=new Map(Object.entries(evidence.markets));
const poolAssets=new Map(Object.entries(evidence.pools));
const usdc='0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65';
const identities=new Map<string,Identity>([...evidence.tokens,{chainId:chain,address:null,name:'Hyperliquid HYPE',symbol:'HYPE',decimals:18}]
  .map(token=>[tokenKey(token.chainId,token.address),token]));

export function tokenMetadata(chainId:number,address:string|null) {
  const key=tokenKey(chainId,address);
  const token=identities.get(key);
  return token?{...token,logo:icons.get(key)??null}:undefined;
}

export function marketAssetsFor(row:Pick<Opportunity,'id'|'chainId'|'contract'|'venue'|'tokenBalances'>) {
  if (row.chainId!==chain) return [];
  const contract=row.contract.toLowerCase();
  const lending=row.venue==='Kinlend'&&contract===evidence.kinlendCore?marketAssets.get(row.id):undefined;
  const pool=poolAssets.get(row.id);
  const addresses=lending?[lending,usdc]:row.tokenBalances?.map(item=>item.token)??(pool?.contract===contract?pool.tokens:[]);
  const pair=addresses.map(address=>tokenMetadata(row.chainId,address.toLowerCase()===nativeAddress?null:address));
  return pair.length===2 && pair.every(token=>token!==undefined)?pair:[];
}

function Mark({logo,name,className,size=24,fallback}:{
  logo?:BrandAsset|null;name:string;className:string;size?:number;fallback:ReactNode;
}) {
  const [failed,setFailed]=useState(false);
  if (logo?.path && !failed) return <img className={className} src={logo.path} alt="" width={size} height={size}
    title={logo.representation??name} decoding="async" onError={()=>setFailed(true)}/>;
  return fallback;
}

function TokenIdentificationIcon({token,className,size}:{
  token:Identity & {logo:BrandAsset|null};className:string;size:number;
}) {
  const label=`Custom Elysium Vault identification icon for ${token.symbol}`;
  const hasEquityPrefix=token.symbol.startsWith('EQ') && token.symbol.length>4;
  const ticker=hasEquityPrefix?token.symbol.slice(2):token.symbol;
  const tickerSize=ticker.length>5?6:8;
  return <svg className={className+' asset-icon-custom'} role="img" aria-label={label} viewBox="0 0 28 28" width={size} height={size}>
    <title>{label}</title>
    <rect x="1" y="1" width="26" height="26" rx="7" fill={token.logo?.identificationColor??'#414753'}/>
    <rect x="3" y="3" width="22" height="22" rx="5.5" fill="none" stroke="#fff" strokeOpacity=".28"/>
    <g fill="#fff" textAnchor="middle" dominantBaseline="middle" fontFamily="system-ui, sans-serif" fontWeight="750" aria-hidden="true">
      {hasEquityPrefix && <text x="14" y="10" fontSize="5" letterSpacing=".7" opacity=".88">EQ</text>}
      <text x="14" y={hasEquityPrefix?18:14.5} fontSize={tickerSize}>{ticker}</text>
    </g>
  </svg>;
}

export function TokenIcon({chainId,address}:{chainId:number;address:string|null}) {
  const token=tokenMetadata(chainId,address);
  if (!token) return null;
  const circleMinimum=token.symbol==='USDC';
  const className='asset-icon'+(circleMinimum?' usdc':'');
  const size=circleMinimum?32:28;
  return <Mark key={tokenKey(chainId,address)} logo={token.logo} name={token.name}
    className={className} size={size} fallback={<TokenIdentificationIcon token={token} className={className} size={size}/>}/>;
}

export function ProtocolIcon({venue,chainId}:{venue:string;chainId:number}) {
  const logo=chainId===chain?venues.get(venue):undefined;
  const className=logo?.wordmark?'venue-icon venue-wordmark':'venue-icon';
  const label='Logo unavailable for '+venue;
  return <Mark key={chainId+':'+venue} logo={logo} name={venue} className={className}
    fallback={<span className={className+' icon-unavailable'} role="img" aria-label={label} title={label}><ImageOff aria-hidden="true"/></span>}/>;
}
