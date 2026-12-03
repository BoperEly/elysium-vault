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
// Owner review on loopback only. Public-use rights for these four images remain unresolved.
const previewArtwork:Partial<Record<string,string>>=import.meta.env.DEV && typeof window !== 'undefined' &&
  ['127.0.0.1','localhost','[::1]'].includes(window.location.hostname) ? {
    '99901:0x5ceff5c7316067b81b537a9ae011d6882f0a558a':'https://kinlend.org/tokens/eqnvda.png',
    '99901:0x7559191f12413d122493fe43de6d0b4544c6579f':'https://kinlend.org/tokens/eqtsla.png',
    '99901:0x547a2a9c5af6e4372ead794e80eaf3f42dbbaaac':'https://kinlend.org/tokens/blob.png',
    '99901:0x49c08c6bb912f512a467a2973fb93cb2c91436de':'https://cdn.dexscreener.com/cms/images/QV1zygmmtn8pZkCQ?width=800&height=800&quality=95&format=auto',
  } : {};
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

export function hasTokenArtwork(chainId:number,address:string|null) {
  const key=tokenKey(chainId,address);
  return Boolean(icons.get(key)?.path || previewArtwork[key]);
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

function Mark({logo,previewPath,name,className,size=24,venueFallback=false}:{
  logo?:BrandAsset|null;previewPath?:string;name:string;className:string;size?:number;venueFallback?:boolean;
}) {
  const [failed,setFailed]=useState(false);
  const path=logo?.path??previewPath;
  if (path && !failed) return <img className={className} src={path} alt="" width={size} height={size}
    title={logo?.representation??name} decoding="async" referrerPolicy={previewPath?'no-referrer':undefined} onError={()=>setFailed(true)}/>;
  if (!venueFallback) return null;
  const label='Logo unavailable for '+name;
  return <span className={className+' icon-unavailable'} role="img" aria-label={label} title={label}><ImageOff aria-hidden="true"/></span>;
}

export function TokenIcon({chainId,address}:{chainId:number;address:string|null}) {
  const token=tokenMetadata(chainId,address);
  const key=tokenKey(chainId,address);
  const previewPath=previewArtwork[key];
  if (!token || (!token.logo?.path && !previewPath)) return null;
  const circleMinimum=token.symbol==='USDC';
  return <Mark key={key} logo={token.logo} previewPath={previewPath} name={token.name}
    className={'asset-icon'+(circleMinimum?' usdc':'')} size={circleMinimum?32:28}/>;
}

export function ProtocolIcon({venue,chainId}:{venue:string;chainId:number}) {
  const logo=chainId===chain?venues.get(venue):undefined;
  return <Mark key={chainId+':'+venue} logo={logo} name={venue} className={logo?.wordmark?'venue-icon venue-wordmark':'venue-icon'} venueFallback/>;
}
