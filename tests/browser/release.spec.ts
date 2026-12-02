import { expect, test } from '@playwright/test';

test('public beta stays read-only and contains the market and risk views', async ({ page, request }) => {
  const origin = process.env.PUBLIC_BETA_URL;
  test.skip(!origin, 'Provide PUBLIC_BETA_URL for the built beta');
  await page.addInitScript(() => {
    (window as Window & { ethereum?: unknown }).ethereum = {
      isMetaMask:true,
      request() { throw Error('The public beta must never use this injected wallet'); },
    };
  });
  await page.setViewportSize({ width:360,height:800 });
  await page.goto(origin + '/?mode=local#landing');
  await expect(page.getByText('Public Beta',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Vault creation, deposits, and strategy allocation are currently unavailable.',{exact:false})).toHaveCount(1);
  await expect(page.getByRole('button', { name:'Connect wallet' })).toHaveCount(0);
  await expect(page.getByRole('link', { name:'Source code', exact:true }).first()).toHaveAttribute('href','https://github.com/BoperEly/elysium-vault');
  const manifest = await request.get(origin + '/local.json');
  expect(manifest.headers()['content-type']).not.toContain('application/json');
  await page.goto(origin + '/?mode=local#create');
  await expect(page.getByText('Vault creation is unavailable on Mainnet')).toBeVisible();
  await expect(page.getByRole('button', { name:'Review vault creation' })).toHaveCount(0);
  await page.goto(origin + '/#strategies');
  await expect(page.getByRole('heading', { name:'Vault strategy eligibility' })).toBeVisible();
  await page.getByRole('link',{name:'View market-level eligibility'}).click();
  await expect(page.getByLabel('Discovery venue coverage')).toContainText('Kinlend');
  expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto(origin + '/#security');
  await expect(page.getByRole('heading', { name:'Strategy review' })).toBeVisible();
  await expect(page.getByText('The current application has not received an independent security audit.', { exact:false })).toBeVisible();
});

test('testnet build awaits a chain-checked approved deployment', async ({ page }) => {
  const origin = process.env.TESTNET_PREVIEW_URL;
  test.skip(!origin, 'Provide TESTNET_PREVIEW_URL for the built testnet rehearsal');
  await page.goto(origin + '/#create');
  await expect(page.getByText('Vault deployment is awaiting approval.', { exact:false })).toBeVisible();
  await expect(page.getByRole('button', { name:'Connect wallet' })).toBeVisible();
  await expect(page.getByRole('button', { name:'Review vault creation' })).toBeDisabled();
  await expect(page.getByLabel('Public release status')).toHaveCount(0);
});

test('deployed beta shows current RPC evidence and recovers from a failed market request', async ({ page, request }) => {
  const origin = process.env.PUBLIC_BETA_URL;
  const api = process.env.PUBLIC_API_URL;
  test.skip(!origin || !api, 'Provide the deployed Pages and Worker origins');
  const loopbackRequests: string[] = [];
  page.on('request', sent => {
    if (['localhost', '127.0.0.1', '[::1]'].includes(new URL(sent.url()).hostname)) loopbackRequests.push(sent.url());
  });
  const loaded = await page.goto(origin + '/#overview');
  expect(loaded?.ok()).toBe(true);
  expect(loaded?.headers()['content-security-policy']).toContain('frame-ancestors');
  await expect(page.locator('.side-status')).toContainText('RPC connected');
  await expect(page.locator('.side-status')).toContainText(/Block [\d,]+/);
  const health = await request.get(api + '/health', { headers: { Origin: origin! } });
  expect(health.status()).toBe(200);
  expect(health.headers()['access-control-allow-origin']).toBe(origin);
  expect(await health.json()).toMatchObject({ mode:'read-only', indexConfigured:false });

  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const discovery = api + '/discovery';
  await page.route(discovery, async route => {
    await gate;
    await route.abort('failed');
  });
  await page.goto(origin + '/?recovery=1#markets');
  await expect(page.getByText('Loading market evidence…')).toBeVisible();
  release();
  await expect(page.getByText('Live discovery is unavailable.', { exact:false })).toBeVisible();
  await page.unroute(discovery);
  await page.getByRole('button', { name:'Retry discovery' }).click();
  await expect(page.locator('.discovery-item').first()).toBeVisible();
  expect(loopbackRequests).toEqual([]);
});

test('published build screens the selected allocation and explains historical evidence', async ({ page }) => {
  const origin = process.env.PUBLIC_BETA_URL;
  test.skip(!origin, 'Provide the published redesign origin');
  await page.setViewportSize({ width:360,height:800 });
  await page.goto(origin + '/#markets');
  await page.getByLabel('Compare allocation size').selectOption({label:'25 USDC'});
  await expect(page.getByText('Screening size: 25 USDC')).toBeVisible();
  await page.locator('.discovery-item').getByRole('button',{name:'WHYPE/USDC · Kinlend'}).click();
  const kinlend = page.getByRole('dialog',{name:'Kinlend · WHYPE/USDC'});
  await expect(kinlend.locator('dt:has-text("Required withdrawal liquidity") + dd')).toHaveText('50 USDC');
  await expect(kinlend.locator('dt:has-text("30-day net return") + dd')).toHaveText('Unavailable');
  await kinlend.getByText('Historical observations',{exact:true}).click();
  await expect(kinlend.getByText('Borrow-interest windows can overlap.', {exact:false})).toBeVisible();
  expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(360);
});
