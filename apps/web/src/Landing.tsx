import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Compass, LockKeyhole, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Brand, ReleaseLabels } from './Ui';

export function Landing({ name, repo, beta, status, network, preview }: {
  name:string;repo:string;beta:boolean;status:ReactNode;network:ReactNode;preview:ReactNode;
}) {
  return <div className="landing">
    <header className="landing-header"><div className="marketing-width">
      <Brand name={name}/><nav aria-label="Explore Elysium Vault">
        <a href="#markets">Markets</a><a href="#security">Security</a><a href="#docs">Docs</a>
      </nav><a className="button secondary" href={repo}>Source code <ArrowUpRight aria-hidden="true"/></a>
    </div></header>
    <main className="marketing-width landing-main">
      {status}
      <section className="hero" aria-labelledby="landing-title">
        <div className="hero-copy">
          <div className="hero-context"><span className="hero-context-mark"/><span>Built on Kinetiq Elysium</span></div>
          <h1 id="landing-title">Intelligent capital.<br/><span>Absolute control.</span></h1>
          <p>Non-custodial vault infrastructure and risk-aware yield discovery, built for Elysium.</p>
          <div className="actions"><a className="button primary" href="#overview">Open dashboard <ArrowRight aria-hidden="true"/></a>
            <a className="button ghost" href="#markets">Explore markets <ArrowDownRight aria-hidden="true"/></a></div>
        </div>
        <aside className="hero-network" aria-label="Network status">
          <div className="hero-network-title"><Activity aria-hidden="true"/> Elysium network</div>{network}
          {beta && <ReleaseLabels/>}
        </aside>
      </section>
      <section className="product-preview" aria-label="Market workspace preview">
        <div className="preview-bar"><span><Compass aria-hidden="true"/> Workspace <b>/</b> Markets</span>
          <a href="#markets">Open explorer <ArrowUpRight aria-hidden="true"/></a></div>
        {preview}
      </section>
      <section className="landing-notes" aria-label="Protocol design">
        <article><LockKeyhole aria-hidden="true"/><h2>Vault architecture</h2><p>Each vault is owned by one wallet and scoped to one asset. Only the owner can move assets out of the vault.</p>
          <a className="text-button" href="#docs">Read the documentation <ArrowRight aria-hidden="true"/></a></article>
        <article><Compass aria-hidden="true"/><h2>Market discovery</h2><p>Compare observed liquidity, indicative supply rates and the evidence behind each strategy’s eligibility.</p>
          <a className="text-button" href="#markets">Explore the evidence <ArrowRight aria-hidden="true"/></a></article>
        <article><ShieldCheck aria-hidden="true"/><h2>Security & transparency</h2><p>Inspect custody permissions, emergency recovery and the independent review gates for production allocation.</p>
          <a className="text-button" href="#security">Review the safeguards <ArrowRight aria-hidden="true"/></a></article>
      </section>
    </main>
    <footer className="marketing-width"><Brand name={name}/><a href={repo}>Public source repository <ArrowUpRight aria-hidden="true"/></a></footer>
  </div>;
}
