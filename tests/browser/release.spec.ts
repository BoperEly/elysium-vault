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
  const release = page.getByLabel('Public release status');
  await expect(release).toContainText('Public Beta');
  await expect(release).toContainText('Mainnet Read-Only');
  await expect(release).toContainText('Production Deposits Disabled');
  await expect(page.getByRole('button', { name:'Connect wallet' })).toHaveCount(0);
  await expect(page.getByRole('link', { name:'Source code', exact:true }).first()).toHaveAttribute('href','https://github.com/BoperEly/elysium-vault');
  const manifest = await request.get(origin + '/local.json');
  expect(manifest.headers()['content-type']).not.toContain('application/json');
  await page.goto(origin + '/?mode=local#create');
  await expect(page.getByRole('button', { name:'Review vault creation' })).toBeDisabled();
  await page.goto(origin + '/#strategies');
  await expect(page.getByRole('heading', { name:'Market discovery' })).toBeVisible();
  await expect(page.getByLabel('Discovery venue coverage')).toContainText('Kinlend');
  expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto(origin + '/#security');
  await expect(page.getByRole('heading', { name:'Strategy risk dashboard' })).toBeVisible();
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
