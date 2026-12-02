import { useEffect, useRef, type ReactNode } from 'react';
import { Brand } from './Ui';
import { VaultProducts } from './VaultProducts';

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
      <Brand name={name}/><nav aria-label="Explore Elysium Vault"><a href="#explore">Vaults</a><a href="#markets">Markets</a><a href="#docs">Documentation</a></nav>
      <a className="button secondary" href="#overview">Open app</a>
    </div></header>
    <main className="marketing-width landing-main">
      {status}
      <section className="hero" aria-labelledby="landing-title">
        <h1 id="landing-title"><span>Your capital.</span>{' '}<span>Your control.</span></h1>
        <p>Personal, non-custodial vaults designed for Elysium. Only the vault owner can withdraw assets.</p>
        <div className="actions"><a className="button primary" href="#explore">Explore vaults</a><a className="button secondary" href="#markets">Explore markets</a></div>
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
