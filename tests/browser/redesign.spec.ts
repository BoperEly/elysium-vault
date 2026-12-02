import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const preview = process.env.REDESIGN_PREVIEW_URL;
const build = process.env.REDESIGN_BUILD_URL;
const publicApi = 'https://elysium-vault-api.boperely-elysium.workers.dev';

test('workspace navigation and live market controls work with keyboard and pointer', async ({page}) => {
  test.skip(!preview,'Start the redesign dev preview with the discovery proxy');
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(preview+'/#overview');
  await page.getByRole('button',{name:'Collapse sidebar'}).click();
  await expect(page.locator('.shell')).toHaveClass(/collapsed/);
  await page.getByRole('button',{name:'Expand sidebar'}).click();
  await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Search workspace'});
  const command=palette.getByRole('textbox',{name:'Find a page'});
  await expect(command).toBeFocused();
  await command.fill('Markets');
  await command.press('Enter');
  await expect(page.getByRole('heading',{name:'Markets',exact:true})).toBeVisible();

  const table=page.locator('.market-table');
  const search=page.getByRole('textbox',{name:'Search markets'});
  await search.fill('Kinlend');
  await page.getByRole('combobox',{name:'Strategy category'}).selectOption('liquidity');
  await expect(page.getByText('No matching markets')).toBeVisible();
  await page.getByRole('button',{name:'Clear filters'}).click();
  await search.fill('Kinlend');
  const sort=table.getByRole('button',{name:'Available liquidity'});
  await sort.click();
  await expect(table.locator('th[aria-sort=descending]')).toContainText('Available liquidity');
  await sort.click();
  await expect(table.locator('th[aria-sort=ascending]')).toContainText('Available liquidity');
  const statuses = page.getByRole('combobox',{name:'Eligibility filter'});
  const firstStatus=(await table.locator('tbody .status').first().innerText()).trim();
  await statuses.selectOption({label:firstStatus});
  await expect(table.locator('tbody tr').first()).toBeVisible();
  for (const row of await table.locator('tbody tr').all()) await expect(row.locator('.status')).toHaveText(firstStatus);
  await statuses.selectOption('');
  await page.getByRole('combobox',{name:'Compare allocation size'}).selectOption({label:'25 USDC'});
  await expect(page.getByText('Proposed allocation 25 USDC.')).toBeVisible();
  const opener=table.getByRole('button',{name:/^WHYPE\/USDC Kinlend/});
  await opener.click();
  const drawer=page.getByRole('dialog',{name:'Kinlend · WHYPE/USDC'});
  await expect(drawer.locator('dt:has-text("Required withdrawal liquidity") + dd')).toHaveText('50 USDC');
  await drawer.getByText('Historical supply APR and market observations').click();
  await expect(drawer.locator('.market-history-list li').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(opener).toBeFocused();

  await page.setViewportSize({width:390,height:844});
  const toggle=page.getByRole('button',{name:'Toggle navigation'});
  await toggle.click();
  await expect(page.getByRole('navigation',{name:'Primary'}).getByRole('link',{name:'Overview'})).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await toggle.click();
  await page.getByRole('navigation',{name:'Primary'}).getByRole('link',{name:'Security & risk'}).click();
  await expect(page.getByRole('heading',{name:'Security & risk',exact:true})).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded','false');
});

test('compiled public build stays read-only and recovers from discovery failure', async ({page,request}) => {
  test.skip(!build,'Start Vite preview for the compiled public-beta build');
  const origin = new URL(build!).origin;
  await page.addInitScript(()=>{
    Object.defineProperty(window,'ethereum',{value:{isMetaMask:true,request(){throw Error('Unexpected injected wallet request');}}});
  });
  const sent:string[]=[];
  page.on('request',outgoing=>{if (outgoing.method()==='POST') sent.push(outgoing.url());});
  let fail=false;
  await page.route(publicApi+'/**',async route=>{
    if (fail && new URL(route.request().url()).pathname==='/discovery') return route.abort('failed');
    const response=await fetch(route.request().url(),{signal:AbortSignal.timeout(8000)});
    await route.fulfill({status:response.status,json:await response.json(),headers:{'access-control-allow-origin':origin}});
  });
  await page.goto(build+'/?mode=local#create');
  await expect(page.getByLabel('Public release status')).toContainText('Production Deposits Disabled');
  await expect(page.getByRole('button',{name:'Connect wallet'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Review vault creation'})).toBeDisabled();
  expect((await request.get(build+'/local.json')).headers()['content-type']).not.toContain('application/json');
  fail=true;
  await page.goto(build+'/#markets');
  await expect(page.getByText('Live discovery is unavailable.')).toBeVisible();
  fail=false;
  await page.getByRole('button',{name:'Retry discovery'}).click();
  await expect(page.locator('.market-table tbody tr').first()).toBeVisible({timeout:15_000});
  await expect(page.locator('.side-status')).toContainText(/Block [\d,.]+/);
  expect(sent).toEqual([]);
});

const routes=['landing','overview','vaults','explore','create','fund','strategies','markets','analytics','history','security','docs','settings','emergency'];
test('every redesign route fits desktop, tablet and mobile widths', async ({page}) => {
  test.skip(!preview,'Start the redesign dev preview');
  test.setTimeout(180_000);
  const output=process.env.REDESIGN_SCREENSHOTS;
  for (const width of [1440,1920,768,390]) {
    const folder=output?join(output,String(width)):undefined;
    if (folder) await mkdir(folder,{recursive:true});
    await page.setViewportSize({width,height:width>=1440?1000:width===768?1024:844});
    for (const route of routes) {
      await page.goto(preview+'/#'+route,{waitUntil:'domcontentloaded'});
      await expect(page.getByRole('heading',{level:1})).toBeVisible();
      if (['landing','overview','markets','strategies','security'].includes(route)) {
        await expect(page.locator('.market-table tbody tr').first()).toBeVisible();
      }
      await page.evaluate(()=>document.fonts.ready);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),`${width}px #${route}`).toBeLessThanOrEqual(width);
      if (folder) await page.screenshot({path:join(folder,route+'.png'),animations:'disabled',fullPage:route==='landing'});
    }
  }
});
