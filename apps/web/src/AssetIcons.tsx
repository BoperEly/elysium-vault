import branding from './asset-branding.json';
import evidence from './verified-assets.json';
import type { Opportunity } from '../../../packages/shared/src/discovery';

type BrandAsset = {path:string|null;source:string;terms:string;attribution:string;representation?:string};
type Identity = {name:string;symbol:string;chainId:number;address:string|null;decimals:number};
const chain=99901;
const tokenKey=(chainId:number,address:string|null)=>chainId+':'+(address?.toLowerCase()??'native');
const icons=new Map<string,BrandAsset>(Object.entries(branding.tokens));
const venues=new Map<string,BrandAsset>(Object.entries(branding.protocols));
const marketAssets=new Map(Object.entries(evidence.markets));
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
  const pinned=row.venue==='Kinlend'&&row.contract.toLowerCase()===evidence.kinlendCore?marketAssets.get(row.id):undefined;
  const addresses=pinned?[pinned,usdc]:row.tokenBalances?.map(item=>item.token)??[];
  return addresses.map(address=>tokenMetadata(row.chainId,address)).filter(token=>token!==undefined);
}

export function TokenIcon({chainId,address,describeMissing=false}:{chainId:number;address:string|null;describeMissing?:boolean}) {
  const token=tokenMetadata(chainId,address);
  if (!token?.logo?.path) return describeMissing&&token?<small title={token.name}>{token.name} · Logo unavailable</small>:null;
  return <img className={'asset-icon'+(token.symbol==='USDC'?' usdc':'')} src={token.logo.path} alt="" width={22} height={22}
    title={token.logo.representation??token.name}/>;
}

export function ProtocolIcon({venue,chainId,describeMissing=false}:{venue:string;chainId:number;describeMissing?:boolean}) {
  const logo=chainId===chain?venues.get(venue):undefined;
  return logo?.path?<img className="venue-icon" src={logo.path} alt="" title={venue} width={22} height={22}/>:
    describeMissing&&logo?<small>{venue} · Logo unavailable</small>:null;
}
