import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { formatUnits } from 'viem';

const preview = process.env.REDESIGN_PREVIEW_URL;
const build = process.env.REDESIGN_BUILD_URL;
const publicApi = 'https://elysium-vault-api.boperely-elysium.workers.dev';

test('workspace navigation and live market controls work with keyboard and pointer', async ({page}) => {
  test.skip(!preview,'Start the redesign dev preview with the discovery proxy');
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(preview+'/portfolio');
  await expect(page.getByRole('navigation',{name:'Primary'})).toBeVisible();
  await expect(page.locator('aside')).toHaveCount(0);
  await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Search workspace'});
  const command=palette.getByRole('textbox',{name:'Find a page'});
  await expect(command).toBeFocused();
  await command.fill('Markets');
  const live=page.waitForResponse(response=>new URL(response.url()).pathname==='/discovery'&&response.ok());
  await command.press('Enter');
  await expect(page.getByRole('heading',{name:'Markets',exact:true})).toBeVisible();
  const observations=(await (await live).json()).opportunities as {market:string;venue:string;withdrawable:string|null}[];

  const table=page.locator('.market-table');
  const search=page.getByRole('textbox',{name:'Search markets'});
  await search.fill('Kinlend');
  await page.getByRole('button',{name:'Liquidity pools',exact:true}).click();
  await expect(page.getByText('No matching markets')).toBeVisible();
  await page.getByRole('button',{name:'Clear filters'}).click();
  await search.fill('Kinlend');
  const sort=table.getByRole('button',{name:'Market liquidity'});
  await expect(table.locator('th[aria-sort=descending]')).toContainText('Market liquidity');
  await sort.click();
  await expect(table.locator('th[aria-sort=ascending]')).toContainText('Market liquidity');
  await page.getByText('Screening filters',{exact:true}).click();
  const statuses = page.getByRole('combobox',{name:'Market status filter'});
  const firstStatus=(await table.locator('tbody .status').first().innerText()).trim();
  await statuses.selectOption({label:firstStatus});
  await expect(table.locator('tbody tr').first()).toBeVisible();
  for (const row of await table.locator('tbody tr').all()) await expect(row.locator('.status')).toHaveText(firstStatus);
  await statuses.selectOption('');
  await page.getByRole('combobox',{name:'Compare allocation size'}).selectOption({label:'25 USDC'});
  await expect(page.getByText('Screening size: 25 USDC')).toBeVisible();
  const opener=table.getByRole('button',{name:'WHYPE/USDC · Kinlend'});
  const source=observations.find(row=>row.market==='WHYPE/USDC'&&row.venue==='Kinlend');
  expect(source?.withdrawable).toMatch(/^\d+$/);
  await opener.click();
  const drawer=page.getByRole('dialog',{name:'Kinlend · WHYPE/USDC'});
  await expect(drawer.locator('dt:has-text("Available liquidity observed") + dd')).toHaveText(formatUnits(BigInt(source!.withdrawable!),6)+' USDC');
  await expect(drawer.locator('dt:has-text("Required withdrawal liquidity") + dd')).toHaveText('50 USDC');
  await expect(drawer.getByText('Screening result',{exact:false})).toBeVisible();
  await expect(drawer.locator('.risk-reasons li').first()).toBeVisible();
  await drawer.getByText('Historical observations',{exact:true}).click();
  await expect(drawer.locator('.market-history-list li').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(opener).toBeFocused();

  await page.setViewportSize({width:390,height:844});
  const toggle=page.getByRole('button',{name:'Toggle navigation'});
  await toggle.click();
  await expect(page.getByRole('navigation',{name:'Primary'}).getByRole('link',{name:'Earn',exact:true})).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await toggle.click();
  await page.getByRole('navigation',{name:'Primary'}).getByRole('link',{name:'Portfolio'}).click();
  await expect(page.getByRole('heading',{name:'Portfolio',exact:true})).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded','false');
});

test('vault product pages are separate from all live market pairs', async ({page}) => {
  test.skip(!preview,'Start the redesign dev preview with the discovery proxy');
  for (const route of ['landing','explore']) {
    await page.goto(preview+'/'+route);
    const planned=page.getByRole('region',{name:'Planned Mainnet vaults'});
    await expect(planned.getByRole('heading',{name:'USDC Vault'})).toBeVisible();
    await expect(planned.getByRole('heading',{name:'HYPE Vault'})).toBeVisible();
    await expect(planned.getByText('Planned · Deposits closed',{exact:true})).toHaveCount(2);
    await expect(planned.locator('img.asset-icon')).toHaveCount(2);
    await expect(page.locator('.market-table')).toHaveCount(0);
  }
  await page.goto(preview+'/');
  const live=page.waitForResponse(response=>new URL(response.url()).pathname==='/discovery'&&response.ok());
  await page.getByRole('link',{name:'Launch app',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Earn',level:1})).toBeVisible();
  const nav=page.getByRole('navigation',{name:'Primary'});
  await expect(nav.getByRole('link',{name:'Activity'})).toBeVisible();
  const data=await (await live).json();
  expect(data.productionEnabled).toBe(false);
  const table=page.locator('.market-table');
  await expect(table.locator('tbody tr')).toHaveCount(data.opportunities.length);
  for (const observed of data.opportunities) {
    const match=table.locator(`[data-market-id="${observed.id}"]`);
    await expect(match.locator('.pair-token')).toHaveCount(2);
    await expect(match.locator('.pair-token .icon-unavailable')).toHaveCount(0);
    await expect(match.locator('.market-link')).toHaveAttribute('aria-label',new RegExp(' · '+observed.venue+'$'));
    await expect(match.locator('.market-status .status')).toHaveText(/^(Unavailable|Under review)$/);
    if (observed.withdrawable!==null) await expect(match.locator('td.market-cash')).toHaveText(formatUnits(BigInt(observed.withdrawable),6)+' USDC');
    if (observed.sampledSupplyAprBps!==null) await expect(match.locator('td.market-rate')).toHaveText((observed.sampledSupplyAprBps/100).toFixed(2)+'%');
  }
  await expect(table.getByRole('button',{name:'kHYPE/WHYPE · Aero'}).locator('.pair-token img')).toHaveCount(2);
  await expect(table.getByRole('button',{name:'MONTRA/WHYPE · RamsesX'}).locator('.pair-token img')).toHaveCount(2);
  const stock=table.getByRole('button',{name:'EQNVDA/USDC · Kinlend'});
  await expect(stock.locator('.pair-token').first().locator('span[title]')).toHaveText('EQNVDA');
  await expect(stock.locator('.pair-token').first().locator('img')).toHaveAttribute('src','https://kinlend.org/tokens/eqnvda.png');
  await expect(table.getByRole('button',{name:'WHYPE/USDC · Kinlend'}).locator('.pair-token img')).toHaveCount(2);
  await expect(table.locator('.venue-icon')).toHaveCount(0);
  await page.getByText('Monitored protocols',{exact:false}).click();
  await expect(page.locator('.discovery-venues img[src="/assets/protocols/aero.svg"]')).toBeVisible();
  await expect(page.locator('.discovery-venues img[src="/assets/protocols/ramses.svg"]')).toBeVisible();
  await expect(table.locator('img').first()).toBeVisible();
  await expect.poll(async()=>table.locator('img').evaluateAll(images=>images.every(image=>(image as HTMLImageElement).naturalWidth>0))).toBe(true);
  await page.getByRole('link',{name:'Strategy & risk'}).click();
  await expect(page.getByRole('heading',{name:'USDC lending'})).toBeVisible();
  await expect(page.locator('.strategy-candidate').getByText('Kinlend',{exact:true})).toBeVisible();
  await expect(page.locator('.market-table')).toHaveCount(0);
});

test('compiled public build stays read-only and recovers from discovery failure', async ({page,request}) => {
  test.skip(!build,'Start Vite preview for the compiled public-beta build');
  const origin = new URL(build!).origin;
  await page.addInitScript(()=>{
    Object.defineProperty(window,'ethereum',{value:{isMetaMask:true,request(){throw Error('Unexpected injected wallet request');}}});
  });
  const sent:string[]=[];
  const browserErrors:string[]=[];
  page.on('pageerror',error=>browserErrors.push(error.message));
  page.on('console',message=>{
    if (message.type()==='error' && !fail) browserErrors.push(message.text());
  });
  page.on('request',outgoing=>{if (outgoing.method()==='POST') sent.push(outgoing.url());});
  let fail=false;
  await page.route(publicApi+'/**',async route=>{
    if (fail && new URL(route.request().url()).pathname==='/discovery') return route.abort('failed');
    const response=await fetch(route.request().url(),{signal:AbortSignal.timeout(8000)});
    await route.fulfill({status:response.status,json:await response.json(),headers:{'access-control-allow-origin':origin}});
  });
  await page.setViewportSize({width:320,height:844});
  await page.goto(build+'/');
  await expect(page).toHaveTitle('Erolend');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href','https://erolend.xyz/');
  const robots=await request.get(build+'/robots.txt');
  expect(robots.headers()['content-type']).toContain('text/plain');
  expect(await robots.text()).toContain('Sitemap: https://erolend.xyz/sitemap.xml');
  const sitemap=await request.get(build+'/sitemap.xml');
  expect(sitemap.headers()['content-type']).toContain('xml');
  expect(await sitemap.text()).toContain('<loc>https://erolend.xyz/</loc>');
  for (const [asset,contentType] of [['favicon.png','image/png'],['social.jpg','image/jpeg']]) {
    const response=await request.get(build+'/assets/brand/'+asset);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain(contentType);
  }
  const rightNav=page.locator('.landing-actions').getByRole('link');
  await expect(rightNav.nth(0)).toHaveAccessibleName('Erolend on X');
  await expect(rightNav.nth(1)).toHaveAccessibleName('Erolend on GitHub');
  await expect(rightNav.nth(2)).toHaveText('Launch app');
  for (const [index,url] of ['https://x.com/ErolendXyz','https://github.com/erolend/erolend'].entries()) {
    await expect(rightNav.nth(index)).toHaveAttribute('href',url);
    await expect(rightNav.nth(index)).toHaveAttribute('target','_blank');
    await expect(rightNav.nth(index)).toHaveAttribute('rel','noopener noreferrer');
    await expect(rightNav.nth(index)).toHaveAttribute('title',/Erolend on/);
  }
  await expect(page.getByRole('contentinfo').getByRole('link',{name:'Erolend on X'})).toHaveAttribute('href','https://x.com/ErolendXyz');
  await expect(page.locator('meta[name="twitter:site"]')).toHaveAttribute('content','@ErolendXyz');
  expect(await page.locator('.landing-header').evaluate(header=>header.scrollWidth)).toBe(320);
  await expect(page.locator('.hero').getByRole('link',{name:'Docs'})).toBeVisible();
  await page.getByRole('link',{name:'Launch app'}).click();
  await expect(page).toHaveURL(/\/earn$/);
  await expect(page).toHaveTitle('Earn | Erolend');
  await expect(page.getByRole('contentinfo').getByRole('link',{name:'Erolend on X'})).toHaveAttribute('href','https://x.com/ErolendXyz');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content',/verified lending market observations/);
  await page.getByRole('button',{name:'Toggle navigation'}).click();
  await page.getByRole('navigation',{name:'Primary'}).getByRole('link',{name:'Docs'}).click();
  await expect(page).toHaveTitle('Docs | Erolend');
  await page.goto(build+'/docs/official-links-and-support');
  await expect(page.getByRole('link',{name:'erolend.xyz'})).toHaveAttribute('href','https://erolend.xyz');
  await expect(page.getByRole('link',{name:'@ErolendXyz'})).toHaveAttribute('href','https://x.com/ErolendXyz');
  await page.goto(build+'/create?mode=local');
  await expect(page.getByText('Vault creation is unavailable on Mainnet')).toBeVisible();
  await expect(page.getByText('Public Beta',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Connect wallet'})).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Review vault creation'})).toHaveCount(0);
  for (const route of ['fund','emergency','settings']) {
    await page.goto(build+'/'+route+'?mode=local');
    await expect(page.getByRole('button',{name:/review transaction|review strategy exit|revoke executor/i})).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  expect((await request.get(build+'/local.json')).headers()['content-type']).not.toContain('application/json');
  fail=true;
  await page.goto(build+'/markets');
  await expect(page.getByText('Live discovery is unavailable.')).toBeVisible();
  fail=false;
  await page.getByRole('button',{name:'Retry discovery'}).click();
  await expect(page.locator('.market-table tbody tr').first()).toBeVisible({timeout:15_000});
  const asset=page.locator('.asset-icon.usdc').first();
  await expect(asset).toBeVisible();
  expect(await asset.evaluate(image=>(image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('.side-status')).toHaveCount(0);
  await page.getByRole('button',{name:'Connect wallet'}).click();
  await expect(page.getByRole('dialog',{name:'Connect wallet'})).toContainText('Connect to view your balances and positions on Elysium Mainnet.');
  expect(browserErrors).toEqual([]);
  expect(sent).toEqual([]);
});

test('public routes survive reloads, browser history, and legacy link migration', async ({page}) => {
  test.skip(!build, 'Start the compiled public build');
  await page.goto(build + '/?source=shared#history');
  await expect(page).toHaveURL(/\/activity\?source=shared$/);
  await expect(page.getByRole('heading',{name:'Activity',exact:true})).toBeVisible();
  const navigation = page.getByRole('navigation',{name:'Primary'});
  for (const [label,path] of [['Earn','earn'],['Borrow','borrow'],['Portfolio','portfolio'],['Markets','markets'],['Activity','activity'],['Docs','docs']]) {
    await navigation.getByRole('link',{name:label,exact:true}).click();
    await expect(page).toHaveURL(build + '/' + path);
    await page.reload();
    await expect(page.getByRole('heading',{level:1,name:label==='Docs'?'Introduction':label,exact:true})).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href','https://erolend.xyz/' + path);
  }
  await page.goBack();
  await expect(page).toHaveURL(build + '/activity');
  await page.goForward();
  await expect(page).toHaveURL(build + '/docs');
  await page.goto(build + '/?source=shared#docs/collateral-and-liquidation');
  await expect(page).toHaveURL(build + '/docs/collateral-and-liquidation?source=shared');
  await expect(page).toHaveTitle('Collateral and Liquidation | Erolend');
  await page.locator('.brand').click();
  await expect(page).toHaveURL(build + '/');
  await page.goto(build + '/does-not-exist');
  await expect(page.getByText('This route is unavailable',{exact:true})).toBeVisible();
});

test('Mainnet wallet reads real balances and follows account and network changes', async ({page}) => {
  test.skip(!build,'Start Vite preview for the compiled public-beta build');
  const first='0x0000000000000000000000000000000000000001';
  const second='0x0000000000000000000000000000000000000002';
  const methods:string[]=[];
  await page.exposeFunction('recordWalletMethod',(method:string)=>methods.push(method));
  await page.addInitScript(({first})=>{
    const app=window as unknown as {recordWalletMethod:(method:string)=>Promise<number>};
    let chain='0x1';
    let accounts:string[]=[];
    let decline=true;
    const listeners=new Map<string,Set<(value:unknown)=>void>>();
    function emit(event:string,value:unknown) {
      listeners.get(event)?.forEach(listener=>listener(value));
    }
    window.addEventListener('browser-test-account',event=>{
      accounts=[(event as CustomEvent<string>).detail];
      emit('accountsChanged',accounts);
    });
    Object.defineProperty(window,'ethereum',{value:{
      isMetaMask:true,
      on(event:string,listener:(value:unknown)=>void) {
        if (!listeners.has(event)) listeners.set(event,new Set());
        listeners.get(event)?.add(listener);
      },
      removeListener(event:string,listener:(value:unknown)=>void) {listeners.get(event)?.delete(listener);},
      async request({method,params}:{method:string;params?:{chainId:string}[]}) {
        await app.recordWalletMethod(method);
        if (method==='eth_chainId') return chain;
        if (method==='eth_accounts') return accounts;
        if (method==='eth_requestAccounts') {
          if (decline) {
            decline=false;
            throw Object.assign(Error('Test wallet provider details'),{code:4001});
          }
          return accounts=[first];
        }
        if (method==='wallet_switchEthereumChain' && params?.[0]?.chainId==='0x1863d') {
          chain=params[0].chainId;
          emit('chainChanged',chain);
          return null;
        }
        throw Object.assign(Error(method),{code:4200});
      },
    }});
  },{first});
  await page.goto(build+'/portfolio');
  await page.getByRole('button',{name:'Connect wallet',exact:true}).first().click();
  await page.getByRole('button',{name:'Continue with wallet'}).click();
  await expect(page.getByRole('alert')).toHaveText('Wallet connection was declined.');
  await page.getByRole('button',{name:'Connect wallet',exact:true}).first().click();
  await page.getByRole('button',{name:'Continue with wallet'}).click();
  await expect(page.getByText('Switch networks to view the portfolio')).toBeVisible();
  await page.getByRole('button',{name:'Switch network'}).click();
  await expect(page.getByText(first,{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'WHYPE / USDC position'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Simulate unsigned operation'})).toHaveCount(0);
  const balances=page.getByRole('table',{name:'Wallet balances'});
  for (const symbol of ['HYPE','USDC','WHYPE']) {
    await expect(balances.getByRole('cell',{name:new RegExp(`^\\d+(?:\\.\\d+)? ${symbol}$`)}))
      .toBeVisible({timeout:25_000});
  }
  await expect(page.getByText('Outstanding debt',{exact:true})).toBeVisible({timeout:25_000});
  const markets=page.getByRole('combobox',{name:'Lending market'});
  await expect(markets.getByRole('option')).toHaveCount(12);
  const operation=page.getByRole('combobox',{name:'Operation'});
  await expect(operation.getByRole('option')).toHaveCount(9);
  await operation.selectOption('borrow');
  await expect(page.getByText('Requires qualified independent pricing and enforceable settlement bounds.')).toBeVisible();
  await operation.selectOption('repay');
  await expect(page.getByText('Independent transaction review and owner approval are required for this market and operation.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Review operation'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Continue in wallet'})).toHaveCount(0);
  await markets.selectOption({label:'MONTRA / USDC'});
  await expect(page.getByRole('heading',{name:'MONTRA / USDC position'})).toBeVisible();
  await expect(page.getByText('Outstanding debt',{exact:true})).toBeVisible({timeout:25_000});
  await expect(page.getByRole('button',{name:'Simulate unsigned operation'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Sign on local fork'})).toHaveCount(0);
  await page.evaluate(address=>window.dispatchEvent(new CustomEvent('browser-test-account',{detail:address})),second);
  await expect(page.getByText(second,{exact:true})).toBeVisible();
  await expect(page.getByText(first,{exact:true})).toHaveCount(0);
  await page.getByRole('navigation',{name:'Primary'}).getByRole('link',{name:'Earn',exact:true}).click();
  await page.goBack();
  await expect(page.getByText(second,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Disconnect',exact:true}).click();
  await expect(page.getByText('Connect a wallet to view your portfolio',{exact:true})).toBeVisible();
  expect(methods).toContain('eth_requestAccounts');
  expect(methods).toContain('wallet_switchEthereumChain');
  expect(methods.filter(method=>/^(eth_send|eth_sign|personal_sign|wallet_send)/.test(method))).toEqual([]);
});

test('reduced motion keeps controls and evidence visible without entrance animations',async ({page})=>{
  test.skip(!preview,'Start the redesign dev preview');
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:'dark'});
  await page.goto(preview+'/');
  await expect(page.getByRole('heading',{level:1})).toBeVisible();
  expect(await page.getByRole('heading',{level:1}).evaluate(node=>getComputedStyle(node).animationName)).toBe('none');
  expect(await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme)).toBe('light');
  await expect(page.getByRole('region',{name:'Planned Mainnet vaults'})).toBeVisible();
  await expect(page.locator('.shower-still img')).toHaveCount(3);
  await expect(page.locator('.shower-asset')).toHaveCount(0);
});

test('Erolend Borrow and Docs use verified read-only content', async ({page}) => {
  test.skip(!preview,'Start the redesign dev preview with the discovery proxy');
  const live=page.waitForResponse(response=>new URL(response.url()).pathname==='/discovery'&&response.ok());
  await page.goto(preview+'/borrow');
  const data=await (await live).json();
  expect(data.productionEnabled).toBe(false);
  const table=page.getByRole('table',{name:'Verified borrow markets'});
  await expect(table.locator('tbody tr')).toHaveCount(data.opportunities.filter((row:{venue:string;kind:string})=>row.venue==='Kinlend'&&row.kind==='lending').length);
  await page.getByRole('searchbox',{name:'Search borrow markets'}).fill('WHYPE');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await table.getByRole('button',{name:'Details for WHYPE / USDC'}).click();
  const details=page.getByRole('dialog');
  await expect(details.getByText('Kinlend',{exact:true})).toBeVisible();
  await expect(details.getByText('77%',{exact:true})).toBeVisible();
  await expect(details.getByText('Not qualified',{exact:true})).toBeVisible();
  await expect(details.getByRole('button',{name:/repay|sign|supply|connect/i})).toHaveCount(0);
  await details.getByRole('link',{name:'Collateral and liquidation'}).click();
  const nav=page.getByRole('navigation',{name:'Docs articles',exact:true});
  await expect(nav.getByRole('link')).toHaveCount(26);
  const anchors=await nav.getByRole('link').evaluateAll(links=>links.map(link=>({url:link.getAttribute('href'),title:link.textContent?.trim()})));
  expect(new Set(anchors.map(link=>link.url)).size).toBe(26);
  for (const {url,title} of anchors) {
    expect(url).toMatch(/^\/docs\//);
    await page.goto(new URL(url!, preview!).href);
    await expect(page.getByRole('heading',{level:1,name:title,exact:true})).toBeVisible();
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Browse docs'}).click();
  await nav.getByRole('searchbox').fill('terms of use');
  await nav.getByRole('link',{name:'Terms of Use — Draft'}).click();
  await expect(page.getByRole('note')).toContainText('Draft for owner and legal review');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});

const routes={landing:'Your capital. Your possibilities.',earn:'Earn',borrow:'Borrow',overview:'Earn',vaults:'Portfolio',explore:'Explore vaults',create:'Create vault',
  fund:'Deposit & withdraw',strategies:'Strategies',markets:'Markets',analytics:'Analytics',history:'Activity',security:'Security & risk',
  docs:'Introduction',settings:'Settings',emergency:'Emergency withdrawal'};
test('every redesign route fits desktop, tablet and mobile widths', async ({page}) => {
  test.skip(!preview,'Start the redesign dev preview');
  test.setTimeout(180_000);
  const output=process.env.REDESIGN_SCREENSHOTS;
  for (const [width,height] of [[1920,1080],[1440,900],[1280,800],[768,1024],[390,844]]) {
    const folder=output?join(output,String(width)):undefined;
    if (folder) await mkdir(folder,{recursive:true});
    await page.setViewportSize({width,height});
    for (const [route,title] of Object.entries(routes)) {
      await page.goto(preview+'/'+route,{waitUntil:'domcontentloaded'});
      await expect(page.getByRole('heading',{level:1,name:title,exact:true})).toBeVisible();
      if (route==='markets') {
        await expect(page.locator('.market-table tbody tr').first()).toBeVisible();
      }
      await page.evaluate(()=>document.fonts.ready);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),`${width}px #${route}`).toBeLessThanOrEqual(width);
      if (folder) {
        if (route==='landing') {
          const notes=page.getByRole('region',{name:'Sources and availability'});
          await notes.scrollIntoViewIfNeeded();
          await expect(notes).toHaveAttribute('data-reveal','shown');
          await page.evaluate(()=>window.scrollTo(0,0));
        }
        await page.screenshot({path:join(folder,route+'.png'),animations:'disabled',fullPage:route==='landing'});
      }
    }
    if (folder) {
      await page.goto(preview+'/markets');
      await page.getByRole('button',{name:'Search workspace'}).click();
      await expect(page.getByRole('dialog',{name:'Search workspace'})).toBeVisible();
      await page.screenshot({path:join(folder,'search-dialog.png'),animations:'disabled'});
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'WHYPE/USDC · Kinlend'}).click();
      await expect(page.getByRole('dialog',{name:'Kinlend · WHYPE/USDC'})).toBeVisible();
      await page.screenshot({path:join(folder,'market-detail.png'),animations:'disabled'});
    }
  }
});
