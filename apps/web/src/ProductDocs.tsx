import { useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Search } from 'lucide-react';
import content from './product-docs.md?raw';

const docsHref=(slug='introduction')=>`#docs/${slug}`;
const slugFor=(value:string)=>value.toLowerCase().replace(/\s+—\s+draft$/,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const sections=[...content.matchAll(/^# (.+)\n([\s\S]*?)(?=^# |$(?![\s\S]))/gm)].map(([,category,source])=>({
  category, articles:[...source.matchAll(/^## (.+)\n([\s\S]*?)(?=^## |$(?![\s\S]))/gm)].map(([,title,text])=>({
    title,slug:slugFor(title),text:text.trim(),category,
  })),
}));
const articles=sections.flatMap(section=>section.articles);
const diagrams:Record<string,{label:string;steps:string[]}>={
  'personal-vaults':{label:'Personal vault custody',steps:['Owner wallet','Asset-specific vault','Owner-authorized settlement']},
  'lending-interest':{label:'Interest flow in a lending strategy',steps:['Borrower interest','External lending market','Value accrues to supplier shares']},
  borrow:{label:'Future borrowing lifecycle',steps:['Supply collateral','Borrow and monitor','Repay and withdraw']},
  'collateral-and-liquidation':{label:'External liquidation process',steps:['Collateral value changes','Debt crosses the liquidation threshold','Market can seize collateral']},
  'capital-allocation':{label:'Future strategy qualification',steps:['Market observation','Pricing and risk checks','Explicit owner consent']},
};
const related:Record<string,string[]>={
  introduction:['getting-started','product-availability'], 'getting-started':['product-availability','official-links-and-support'],
  earn:['personal-vaults','lending-interest','capital-allocation'], borrow:['collateral-and-liquidation','oracle-and-liquidity-risks','fees'],
  markets:['borrow','transparency-and-external-protocols'], 'portfolio-and-activity':['personal-vaults','withdrawals-and-emergency-recovery'],
  'capital-allocation':['risk-management','automation'], automation:['security-architecture','capital-allocation'],
  'security-architecture':['security-status','withdrawals-and-emergency-recovery'], 'security-status':['risk-disclosure','official-links-and-support'],
  'risk-disclosure':['terms-of-use','privacy-policy'],
};

function Inline({text}:{text:string}) {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\((?:#docs\/[\w-]+|https:\/\/[^\s)]+)\))/g).map((part,index)=>{
    if (part.startsWith('**')) return <strong key={index}>{part.slice(2,-2)}</strong>;
    const link=part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) return <a key={index} href={link[2]} rel={link[2].startsWith('https:')?'noreferrer':undefined}>{link[1]}</a>;
    return part;
  });
}

function ArticleBody({blocks}:{blocks:string[]}) {
  return blocks.map((block,index)=>{
    if (block.startsWith('### ')) return <h2 key={index}>{block.slice(4)}</h2>;
    const lines=block.split('\n');
    if (lines.every(line=>/^- /.test(line))) return <ul key={index}>{lines.map(line=><li key={line}><Inline text={line.slice(2)}/></li>)}</ul>;
    if (lines.every(line=>/^\d+\. /.test(line))) return <ol key={index}>{lines.map(line=><li key={line}><Inline text={line.replace(/^\d+\. /,'')}/></li>)}</ol>;
    return <p key={index}><Inline text={block}/></p>;
  });
}

export function ProductDocs({slug}:{slug:string}) {
  const [query,setQuery]=useState('');
  const [expanded,setExpanded]=useState(false);
  const index=articles.findIndex(article=>article.slug===slug);
  const article=articles[index];
  const blocks=article?.text.split(/\n\n+/)??[];
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results=words.length?articles.filter(({title,text,category})=>{
    const haystack=(title+' '+category+' '+text).toLowerCase();
    return words.every(word=>haystack.includes(word));
  }).sort((a,b)=>Number(b.title.toLowerCase().includes(query.trim().toLowerCase()))-Number(a.title.toLowerCase().includes(query.trim().toLowerCase()))):[];
  const next=article?articles[index+1]:undefined;
  const previous=article?articles[index-1]:undefined;
  const diagram=diagrams[slug];
  const relatedArticles=articles.filter(item=>related[slug]?.includes(item.slug));

  function articleLink(item:(typeof articles)[number]) {
    return <li key={item.slug}><a href={docsHref(item.slug)} aria-current={slug===item.slug?'page':undefined} onClick={()=>setExpanded(false)}>{item.title}</a></li>;
  }
  return <div className="product-docs">
    <aside className="docs-sidebar">
      <button className="button secondary docs-menu-toggle" type="button" aria-expanded={expanded} aria-controls="docs-navigation" onClick={()=>setExpanded(!expanded)}>
        <BookOpen aria-hidden="true"/> Browse docs
      </button>
      <nav className={'docs-navigation'+(expanded?' expanded':'')} id="docs-navigation" aria-label="Docs articles">
        <label className="input-with-icon"><Search aria-hidden="true"/><input type="search" placeholder="Search docs" value={query} onChange={event=>setQuery(event.target.value)} aria-label="Search docs"/></label>
        {words.length>0 ? <div className="docs-group"><h2>Search results</h2><p aria-live="polite">{results.length===0?'No articles found':`${results.length} articles`}</p>
          <ul>{results.map(articleLink)}</ul></div> : sections.map(section=><div className="docs-group" key={section.category}>
          <h2>{section.category}</h2><ul>{section.articles.map(articleLink)}</ul>
        </div>)}
      </nav>
    </aside>
    {article?<article className="docs-article">
      <header><p className="docs-category">{article.category}</p><h1>{article.title}</h1>
        {article.title.endsWith('Draft')&&<p className="notice" role="note">Draft for owner and legal review.</p>}
      </header>
      <ArticleBody blocks={blocks}/>
      {diagram&&<figure className="docs-flow"><figcaption>{diagram.label}</figcaption><ol>{diagram.steps.map(step=><li key={step}>{step}</li>)}</ol></figure>}
      {relatedArticles.length>0&&<section className="docs-related"><h2>Related articles</h2><ul>{relatedArticles.map(articleLink)}</ul></section>}
      <nav className="docs-pagination" aria-label="More Docs articles">
        {previous&&<a href={docsHref(previous.slug)}><ArrowLeft aria-hidden="true"/><span><small>Previous</small>{previous.title}</span></a>}
        {next&&<a href={docsHref(next.slug)}><span><small>Next</small>{next.title}</span><ArrowRight aria-hidden="true"/></a>}
      </nav>
    </article>:<article className="docs-article"><h1>Article unavailable</h1><p><a href={docsHref()}>Go to the introduction</a></p></article>}
  </div>;
}
