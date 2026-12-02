import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import branding from './asset-branding.json';
import evidence from './verified-assets.json';
import type { Opportunity } from '../../../packages/shared/src/discovery';

type BrandAsset = {path:string|null;source:string;terms:string;attribution:string;representation?:string;wordmark?:boolean};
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

function Mark({logo,name,className,size=24,venueFallback=false}:{
  logo?:BrandAsset|null;name:string;className:string;size?:number;venueFallback?:boolean;
}) {
  const [failed,setFailed]=useState(false);
  if (logo?.path && !failed) return <img className={className} src={logo.path} alt="" width={size} height={size}
    title={logo.representation??name} decoding="async" onError={()=>setFailed(true)}/>;
  if (!venueFallback) return null;
  const label='Logo unavailable for '+name;
  return <span className={className+' icon-unavailable'} role="img" aria-label={label} title={label}><ImageOff aria-hidden="true"/></span>;
}

export function TokenIcon({chainId,address}:{chainId:number;address:string|null}) {
  const token=tokenMetadata(chainId,address);
  if (!token?.logo?.path) return null;
  const circleMinimum=token.symbol==='USDC';
  return <Mark key={tokenKey(chainId,address)} logo={token.logo} name={token.name}
    className={'asset-icon'+(circleMinimum?' usdc':'')} size={circleMinimum?32:28}/>;
}

export function ProtocolIcon({venue,chainId}:{venue:string;chainId:number}) {
  const logo=chainId===chain?venues.get(venue):undefined;
  return <Mark key={chainId+':'+venue} logo={logo} name={venue} className={logo?.wordmark?'venue-icon venue-wordmark':'venue-icon'} venueFallback/>;
}
