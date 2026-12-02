import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Activity, BookOpen, ChartNoAxesCombined, CirclePlus, Compass, House, Layers3, Menu, Vault, X,
  PanelLeftClose, PanelLeftOpen, Search, Settings, ShieldCheck, SlidersHorizontal, Wallet, type LucideIcon } from 'lucide-react';
import { Brand, Dialog, Empty, IconButton, Status } from './Ui';

type Page = {id:string; label:string; icon:LucideIcon};
const groups: {label:string;pages:Page[]}[] = [
  {label:'Vaults',pages:[{id:'overview',label:'Overview',icon:House},{id:'explore',label:'Explore vaults',icon:Vault},
    {id:'vaults',label:'My vaults',icon:Wallet},{id:'history',label:'Activity',icon:Activity},
    {id:'analytics',label:'Analytics',icon:ChartNoAxesCombined}]},
  {label:'Research',pages:[{id:'markets',label:'Markets',icon:Compass}]},
  {label:'Resources',pages:[{id:'security',label:'Security & risk',icon:ShieldCheck},{id:'docs',label:'Documentation',icon:BookOpen},
    {id:'settings',label:'Settings',icon:Settings}]},
];
const shortcuts: Page[] = [...groups.flatMap(group=>group.pages),{id:'landing',label:'Home',icon:House},
  {id:'strategies',label:'Strategies',icon:Layers3},{id:'create',label:'Create vault',icon:CirclePlus},
  {id:'fund',label:'Deposit & withdraw',icon:SlidersHorizontal},{id:'emergency',label:'Emergency withdrawal',icon:ShieldCheck}];
const parents: Record<string,string> = {create:'vaults',fund:'vaults',strategies:'markets',emergency:'security'};
const privateRoutes=new Set(['analytics','settings','create','fund','emergency']);
export const pageTitle = (route:string) => shortcuts.find(page=>page.id===route)?.label ?? 'Page unavailable';

export function NetworkStatus({ online, stale, block, lastUpdate }: {online:boolean;stale:boolean;block?:bigint;lastUpdate:string}) {
  return <div className="side-status">
    <Status tone={online?'good':'warn'}>{online?'RPC connected':stale?'RPC data stale':'RPC unavailable'}</Status>
    {block!==undefined && <span>Block {block.toLocaleString()}</span>}{lastUpdate!=='—' && <small>Checked {lastUpdate}</small>}
  </div>;
}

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
      window.location.hash = matches[selection].id;
      onClose();
    }
  }
  return <Dialog title="Search workspace" onClose={onClose} kind="command-dialog">
    <label className="command-search"><Search aria-hidden="true" /><input aria-label="Find a page" placeholder="Find a page…" data-initial-focus
      value={query} onChange={event=>{setQuery(event.target.value);setSelection(0);}} onKeyDown={keydown} /></label>
    {matches.length ? <ul className="command-list" aria-label="Matching pages">{matches.map(({id,label,icon:Icon},i)=><li key={id}>
      <a href={'#'+id} className={i===selection?'selected':''} onMouseEnter={()=>setSelection(i)} onClick={onClose}>
        <Icon aria-hidden="true" />{label}
      </a></li>)}</ul> : <Empty title="No pages match" />}
    <div className="command-hint"><kbd>↑</kbd><kbd>↓</kbd> Navigate <kbd>↵</kbd> Open <kbd>Esc</kbd> Close</div>
  </Dialog>;
}

export function Workspace({ brand, route, menu, setMenu, wallet, network, readOnly, children }: {
  brand:string;route:string;menu:boolean;setMenu:(open:boolean)=>void;wallet:ReactNode;network:ReactNode;readOnly:boolean;children:ReactNode;
}) {
  const [collapsed,setCollapsed] = useState(false);
  const [search,setSearch] = useState(false);
  const sidebarRef=useRef<HTMLElement>(null);
  const mobileToggle=useRef<HTMLDivElement>(null);
  const wasOpen=useRef(false);
  useEffect(()=>{
    if (menu) sidebarRef.current?.querySelector<HTMLAnchorElement>('nav a')?.focus();
    else if (wasOpen.current) mobileToggle.current?.querySelector('button')?.focus();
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
    const desktop=window.matchMedia('(min-width: 901px)');
    const handleResize=()=>{if (desktop.matches) setMenu(false);};
    desktop.addEventListener('change',handleResize);
    window.addEventListener('keydown',listen);
    return ()=>{window.removeEventListener('keydown',listen);desktop.removeEventListener('change',handleResize);};
  },[menu,setMenu]);
  const parent = parents[route];
  return <div className={'shell'+(collapsed?' collapsed':'')}>
    <a href="#workspace-content" className="skip-link" onClick={event=>{event.preventDefault();document.getElementById('workspace-content')?.focus();}}>Skip to content</a>
    {menu && <button className="drawer-scrim" aria-label="Close navigation" tabIndex={-1} onClick={()=>setMenu(false)} />}
    <aside className={'sidebar'+(menu?' open':'')} id="workspace-navigation" ref={sidebarRef}>
      <div className="sidebar-brand"><Brand name={brand}/>{menu&&<IconButton label="Close navigation drawer" onClick={()=>setMenu(false)}><X/></IconButton>}</div>
      <nav aria-label="Primary">{groups.map(group=><div className="nav-group" key={group.label}><h2>{group.label}</h2>
        {group.pages.filter(page=>!readOnly||!privateRoutes.has(page.id)).map(({id,label,icon:Icon})=><a key={id} href={'#'+id} title={label} className={route===id||parent===id?'active':''}
          aria-current={route===id?'page':undefined} onClick={()=>setMenu(false)}><Icon aria-hidden="true"/><span>{label}</span></a>)}
      </div>)}</nav>
      {network&&<div className="sidebar-footer">{network}</div>}
    </aside>
    <div className="workspace-frame">
      <header className="topbar">
        <div className="top-left">
          <div className="desktop-toggle"><IconButton label={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={()=>setCollapsed(!collapsed)}>
            {collapsed?<PanelLeftOpen/>:<PanelLeftClose/>}</IconButton></div>
          <div className="mobile-toggle" ref={mobileToggle}><IconButton label="Toggle navigation" aria-expanded={menu} aria-controls="workspace-navigation" onClick={()=>setMenu(!menu)}>
            <Menu/></IconButton></div>
          <nav className="breadcrumb" aria-label="Breadcrumb">{parent && <><a href={'#'+parent}>{pageTitle(parent)}</a><span aria-hidden="true">/</span></>}
            <span aria-current="page">{pageTitle(route)}</span></nav>
        </div>
        <div className="top-actions" inert={menu}><button type="button" className="search-button" aria-label="Search workspace" onClick={()=>setSearch(true)}>
          <Search aria-hidden="true"/><span>Search</span><kbd>⌘/Ctrl K</kbd></button>{wallet}</div>
      </header>
      <main id="workspace-content" tabIndex={-1} className="workspace-main" inert={menu}><div key={route} className="route-pane">{children}</div></main>
    </div>
    {search && <Palette readOnly={readOnly} onClose={()=>setSearch(false)}/>}
  </div>;
}
