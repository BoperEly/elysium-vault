import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Brand } from './Ui';
import { VaultProducts } from './VaultProducts';
import { hasTokenArtwork, TokenIcon } from './AssetIcons';
import { xProfile } from './siteMetadata';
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
      <Brand name={name}/><nav aria-label="Explore Erolend"><a href="/earn">Earn</a><a href="/borrow">Borrow</a><a href="/markets">Markets</a><a href="/docs">Docs</a></nav>
      <div className="landing-actions">
        {/* Monochrome brand marks from Simple Icons. */}
        <a className="icon-button" href={xProfile} target="_blank" rel="noopener noreferrer" aria-label="Erolend on X" title="Erolend on X">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z"/></svg>
        </a>
        <a className="icon-button" href={repo} target="_blank" rel="noopener noreferrer" aria-label="Erolend on GitHub" title="Erolend on GitHub">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>
        </a>
        <a className="button primary" href="/earn">Launch app</a>
      </div>
    </div></header>
    <main className="marketing-width landing-main">
      {status}
      <section className="hero" aria-labelledby="landing-title">
        <div><p className="hero-tagline">The open capital layer for Elysium.</p>
          <h1 id="landing-title"><span>Your capital.</span>{' '}<span>Your possibilities.</span></h1>
          <p>A unified DeFi experience on Elysium, designed to bring lending, borrowing and intelligent vault strategies together. Explore opportunities while staying in control of your assets.</p>
          <div className="actions"><a className="button secondary" href="/docs">Docs</a></div>
        </div>
        <AssetShower/>
      </section>
      <div className="product-preview"><VaultProducts/></div>
      <section className="landing-notes" aria-label="Sources and availability" ref={evidence}>
        {readOnly && <div><h2>Mainnet access</h2><p>Vault creation, deposits, and strategy allocation are currently unavailable.</p></div>}
        <div><h2>External market research</h2><p>Compare liquidity, indicative rates, and screening results from third-party venues.</p><a className="text-button" href="/markets">Browse market observations</a></div>
      </section>
    </main>
    <footer className="marketing-width"><span>{name}</span><div className="landing-footer-links">
      <a href={xProfile} target="_blank" rel="noopener noreferrer">Erolend on X</a><a href={repo}>Source code</a>
    </div></footer>
  </div>;
}
