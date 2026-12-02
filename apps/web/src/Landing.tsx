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
      <a className="button primary" href="#earn">Open app</a>
    </div></header>
    <main className="marketing-width landing-main">
      {status}
      <section className="hero" aria-labelledby="landing-title">
        <div><h1 id="landing-title"><span>Your capital.</span>{' '}<span>Your control.</span></h1>
        <p>Personal, non-custodial vaults designed for Elysium. Only the vault owner can withdraw assets.</p>
        <div className="actions"><a className="button primary" href="#earn">Open Earn</a><a className="button secondary" href="#docs">Read the documentation</a></div></div>
        <div className="vault-visual" aria-hidden="true">
          <svg viewBox="0 0 540 400" fill="none">
            <defs>
              <linearGradient id="paper-field" x1="540" y1="0" x2="100" y2="380" gradientUnits="userSpaceOnUse"><stop stopColor="#e9e8e0"/><stop offset="1" stopColor="#f8f6ee"/></linearGradient>
              <linearGradient id="vault-metal" x1="160" y1="90" x2="390" y2="310" gradientUnits="userSpaceOnUse"><stop stopColor="#bfc9d8"/><stop offset=".47" stopColor="#536987"/><stop offset="1" stopColor="#1e3048"/></linearGradient>
              <radialGradient id="vault-interior"><stop stopColor="#829bb9"/><stop offset="1" stopColor="#25354a"/></radialGradient>
              <clipPath id="vault-aperture"><circle cx="270" cy="196" r="105"/></clipPath>
            </defs>
            <rect width="540" height="400" rx="16" fill="url(#paper-field)"/>
            <ellipse className="vault-shadow" cx="270" cy="341" rx="133" ry="17" fill="#384d67" opacity=".13"/>
            <g className="vault-ring"><circle cx="270" cy="196" r="131" fill="#243753"/><circle cx="270" cy="190" r="129" fill="url(#vault-metal)" stroke="#25374e" strokeWidth="2"/>
            <circle cx="270" cy="190" r="114" stroke="#e1e7ef" strokeOpacity=".55" strokeWidth="1"/><circle cx="270" cy="196" r="105" fill="url(#vault-interior)" stroke="#233750" strokeWidth="2"/></g>
            <g clipPath="url(#vault-aperture)" className="vault-iris">
              {[0,60,120,180,240,300].map(angle=><g key={angle} transform={'rotate('+angle+' 270 196)'}><path className="vault-blade" d="M270 196 208 86 314 82 363 126 321 181Z" fill="url(#vault-metal)" stroke="#22344a" strokeWidth="2"/></g>)}
              <path className="vault-letter" d="M285 170h-31v50h31m-31-25h24" stroke="#f6f1df" strokeWidth="5" strokeLinecap="round"/>
            </g>
          </svg>
        </div>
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
