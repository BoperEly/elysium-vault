import { useEffect, useRef, type ReactNode } from 'react';
import { Brand } from './Ui';

export function Landing({ name, repo, readOnly, status, preview }: {
  name:string;repo:string;readOnly:boolean;status:ReactNode;preview:ReactNode;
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
      <Brand name={name}/><nav aria-label="Explore Elysium Vault"><a href="#markets">Markets</a><a href="#security">Security</a></nav>
      <a className="button secondary" href="#overview">Open workspace</a>
    </div></header>
    <main className="marketing-width landing-main">
      {status}
      <section className="hero" aria-labelledby="landing-title">
        <h1 id="landing-title"><span>Your capital.</span>{' '}<span>Your control.</span></h1>
        <p>Non-custodial vault infrastructure and transparent DeFi market discovery on Elysium.</p>
        <div className="actions"><a className="button primary" href="#markets">Explore markets</a><a className="button ghost" href="#docs">Documentation</a></div>
      </section>
      <section className="product-preview" aria-label="Market workspace preview">{preview}</section>
      <section className="landing-notes" aria-label="Sources and availability" ref={evidence}>
        <div><h2>Where the data comes from</h2><p>Market observations include their source block and capture time. Open a row to inspect eligibility, liquidity, and available history.</p></div>
        {readOnly && <div><h2>Vault access</h2><p>Market research is available on Mainnet. Vault creation, deposits, and strategy allocation are currently unavailable.</p></div>}
      </section>
    </main>
    <footer className="marketing-width"><span>{name}</span><a href={repo}>Source code</a></footer>
  </div>;
}
