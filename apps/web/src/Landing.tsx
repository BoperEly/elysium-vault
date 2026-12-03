import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Brand } from './Ui';
import { VaultProducts } from './VaultProducts';
import { hasTokenArtwork, TokenIcon } from './AssetIcons';
import registry from './verified-assets.json';

const showerAssets=registry.tokens.filter(token=>hasTokenArtwork(token.chainId,token.address));
const stillAssets=showerAssets.filter(token=>['USDC','kHYPE','EQSPCX'].includes(token.symbol));
const lanes=[-48,-13,22];
const randomBetween=(minimum:number,maximum:number)=>minimum+Math.random()*(maximum-minimum);

function createWave(sequence:number) {
  const assets=[...showerAssets];
  const count=sequence%2===0?3:2;
  const activeLanes=count===3?lanes:[lanes[0],lanes[2]];
  const entrants=activeLanes.slice(0,assets.length).map((lane,index)=>{
    const [asset]=assets.splice(Math.floor(Math.random()*assets.length),1);
    return {asset,style:{'--lane':`${lane+randomBetween(-2,2)}%`,'--size':`${randomBetween(49,65)}px`,
      '--delay':`${index*130+randomBetween(0,37)}ms`,'--duration':`${randomBetween(680,850)}ms`} as CSSProperties};
  });
  return {sequence,entrants};
}

function AssetShower() {
  const field=useRef<HTMLDivElement>(null);
  const [wave,setWave]=useState<ReturnType<typeof createWave>|null>(null);
  useEffect(()=>{
    const element=field.current;
    if (!element) return;
    const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible=!('IntersectionObserver' in window);
    let timer:number|undefined;
    let sequence=0;
    function play() {
      setWave(createWave(sequence++));
      timer=window.setTimeout(play,randomBetween(1560,1930));
    }
    function sync() {
      if (visible&&!document.hidden&&!reducedMotion.matches) {
        if (timer===undefined) play();
      } else {
        window.clearTimeout(timer);
        timer=undefined;
        setWave(null);
      }
    }
    const observer='IntersectionObserver' in window?new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      sync();
    }):undefined;
    observer?.observe(element);
    reducedMotion.addEventListener('change',sync);
    document.addEventListener('visibilitychange',sync);
    sync();
    return ()=>{
      observer?.disconnect();
      window.clearTimeout(timer);
      reducedMotion.removeEventListener('change',sync);
      document.removeEventListener('visibilitychange',sync);
    };
  },[]);
  return <div className="asset-shower" ref={field} aria-hidden="true">
    {wave?wave.entrants.map(({asset,style})=><span className="shower-asset" key={`${wave.sequence}-${asset.address}`} style={style}>
      <TokenIcon chainId={asset.chainId} address={asset.address}/>
    </span>):<div className="shower-still">{stillAssets.map(asset=><TokenIcon key={asset.address} chainId={asset.chainId} address={asset.address}/>)}</div>}
  </div>;
}

export function Landing({ name, repo, readOnly, status }: {
  name:string;repo:string;readOnly:boolean;status:ReactNode;
}) {
  const evidence=useRef<HTMLElement>(null);
  useEffect(()=>{
    const section=evidence.current;
    if (!section || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    const observer=new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting) return;
      section.dataset.reveal='shown';
      observer.disconnect();
    },{threshold:.12});
    section.dataset.reveal='ready';
    observer.observe(section);
    return ()=>{observer.disconnect();delete section.dataset.reveal;};
  },[]);

  return <div className="landing">
    <header className="landing-header"><div className="marketing-width">
      <Brand name={name}/><nav aria-label="Explore Erolend"><a href="#earn">Earn</a><a href="#borrow">Borrow</a><a href="#markets">Markets</a><a href="#docs">Docs</a></nav>
      <a className="button primary" href="#earn">Open app</a>
    </div></header>
    <main className="marketing-width landing-main">
      {status}
      <section className="hero" aria-labelledby="landing-title">
        <div><p className="hero-tagline">The open capital layer for Elysium.</p>
          <h1 id="landing-title"><span>Your capital.</span>{' '}<span>Your possibilities.</span></h1>
          <p>A unified DeFi experience on Elysium, designed to bring lending, borrowing and intelligent vault strategies together. Explore opportunities while staying in control of your assets.</p>
          <div className="actions"><a className="button secondary" href="#docs">Docs</a></div>
        </div>
        <AssetShower/>
      </section>
      <div className="product-preview"><VaultProducts/></div>
      <section className="landing-notes" aria-label="Sources and availability" ref={evidence}>
        {readOnly && <div><h2>Mainnet access</h2><p>Vault creation, deposits, and strategy allocation are currently unavailable.</p></div>}
        <div><h2>External market research</h2><p>Compare liquidity, indicative rates, and screening results from third-party venues.</p><a className="text-button" href="#markets">Browse market observations</a></div>
      </section>
    </main>
    <footer className="marketing-width"><span>{name}</span><a href={repo}>Source code</a></footer>
  </div>;
}
