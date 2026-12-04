import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Activity, BookOpen, ChartNoAxesCombined, CirclePlus, Compass, House, Layers3, Menu, Vault, X,
  Landmark, Search, Settings, ShieldCheck, SlidersHorizontal, Wallet, type LucideIcon } from 'lucide-react';
import { navigate, routePath } from './routing';
import { xProfile } from './siteMetadata';
import { Brand, Dialog, Empty, IconButton } from './Ui';

type Page = {id:string; label:string; icon:LucideIcon};
const navigation: Page[] = [
  {id:'earn',label:'Earn',icon:Layers3},{id:'borrow',label:'Borrow',icon:Landmark},{id:'portfolio',label:'Portfolio',icon:Wallet},
  {id:'markets',label:'Markets',icon:Compass},{id:'history',label:'Activity',icon:Activity},{id:'docs',label:'Docs',icon:BookOpen},
];
const shortcuts: Page[] = [...navigation,{id:'landing',label:'Home',icon:House},{id:'security',label:'Security & risk',icon:ShieldCheck},
  {id:'explore',label:'Explore vaults',icon:Vault},{id:'analytics',label:'Analytics',icon:ChartNoAxesCombined},{id:'settings',label:'Settings',icon:Settings},
  {id:'strategies',label:'Strategies',icon:Layers3},{id:'create',label:'Create vault',icon:CirclePlus},
  {id:'fund',label:'Deposit & withdraw',icon:SlidersHorizontal},{id:'emergency',label:'Emergency withdrawal',icon:ShieldCheck}];
const parents: Record<string,string> = {create:'portfolio',fund:'portfolio',analytics:'portfolio',strategies:'markets',emergency:'portfolio'};
const privateRoutes=new Set(['analytics','settings','create','fund','emergency']);
export const pageTitle = (route:string) => shortcuts.find(page=>page.id===route)?.label ?? 'Page unavailable';

function Palette({ onClose,readOnly }: {onClose:()=>void;readOnly:boolean}) {
  const [query,setQuery] = useState('');
  const [selection,setSelection] = useState(0);
  const matches = shortcuts.filter(page=>(!readOnly||!privateRoutes.has(page.id)) && (page.label+' '+page.id).toLowerCase().includes(query.trim().toLowerCase()));
  function keydown(event:KeyboardEvent<HTMLInputElement>) {
    if (!matches.length) return;
    if (event.key==='ArrowDown' || event.key==='ArrowUp') {
      event.preventDefault();
      setSelection((selection+matches.length+(event.key==='ArrowDown'?1:-1))%matches.length);
    }
    if (event.key==='Enter') {
      navigate(routePath(matches[selection].id));
      onClose();
    }
  }
  return <Dialog title="Search workspace" onClose={onClose} kind="command-dialog">
    <label className="command-search"><Search aria-hidden="true" /><input aria-label="Find a page" placeholder="Find a page…" data-initial-focus
      value={query} onChange={event=>{setQuery(event.target.value);setSelection(0);}} onKeyDown={keydown} /></label>
    {matches.length ? <ul className="command-list" aria-label="Matching pages">{matches.map(({id,label,icon:Icon},i)=><li key={id}>
      <a href={routePath(id)} className={i===selection?'selected':''} onMouseEnter={()=>setSelection(i)} onClick={onClose}>
        <Icon aria-hidden="true" />{label}
      </a></li>)}</ul> : <Empty title="No pages match" />}
    <div className="command-hint"><kbd>↑</kbd><kbd>↓</kbd> Navigate <kbd>↵</kbd> Open <kbd>Esc</kbd> Close</div>
  </Dialog>;
}

export function Workspace({ brand, route, menu, setMenu, wallet, readOnly, children }: {
  brand:string;route:string;menu:boolean;setMenu:(open:boolean)=>void;wallet:ReactNode;readOnly:boolean;children:ReactNode;
}) {
  const [search,setSearch] = useState(false);
  const navRef=useRef<HTMLElement>(null);
  const mobileToggle=useRef<HTMLButtonElement>(null);
  const wasOpen=useRef(false);
  useEffect(()=>{
    if (menu) navRef.current?.querySelector<HTMLAnchorElement>('a')?.focus();
    else if (wasOpen.current && mobileToggle.current?.offsetWidth) mobileToggle.current.focus();
    wasOpen.current=menu;
  },[menu]);
  useEffect(()=>{
    function listen(event:globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==='k' && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        setSearch(true);
      }
      if (event.key==='Escape' && menu && !document.querySelector('dialog[open]')) setMenu(false);
    }
    const desktop=window.matchMedia('(min-width: 941px)');
    const handleResize=()=>{if (desktop.matches) setMenu(false);};
    desktop.addEventListener('change',handleResize);
    window.addEventListener('keydown',listen);
    return ()=>{window.removeEventListener('keydown',listen);desktop.removeEventListener('change',handleResize);};
  },[menu,setMenu]);
  const parent = route.startsWith('docs/')?'docs':parents[route];
  const pages=readOnly?navigation:[...navigation,{id:'settings',label:'Settings'}];
  return <div className="shell">
    <a href="#workspace-content" className="skip-link" onClick={event=>{event.preventDefault();document.getElementById('workspace-content')?.focus();}}>Skip to content</a>
    <header className="topbar"><div className="topbar-inner"><Brand name={brand}/>
      <nav aria-label="Primary" id="workspace-navigation" className={'horizon-nav'+(menu?' open':'')} ref={navRef}>
        {pages.map(({id,label})=><a key={id} href={routePath(id)} className={route===id||parent===id?'active':''}
          aria-current={route===id||parent===id?'page':undefined} onClick={()=>setMenu(false)}>{label}</a>)}
      </nav>
      <div className="top-actions"><IconButton label="Search workspace" onClick={()=>setSearch(true)}><Search aria-hidden="true"/></IconButton>{wallet}
        <button type="button" ref={mobileToggle} className="icon-button mobile-toggle" aria-label="Toggle navigation" aria-expanded={menu}
          aria-controls="workspace-navigation" onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button>
      </div>
    </div></header>
    <main id="workspace-content" tabIndex={-1} className="workspace-main"><div key={route} className="route-pane">{children}</div></main>
    <footer className="workspace-footer"><a href={xProfile} target="_blank" rel="noopener noreferrer">Erolend on X</a></footer>
    {search && <Palette readOnly={readOnly} onClose={()=>setSearch(false)}/>}
  </div>;
}
