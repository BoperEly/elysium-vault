import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import mainnet from '../../deployments/mainnet.json' with { type: 'json' };

async function captureDialog(page:Page,name:string) {
  const output=process.env.REDESIGN_SCREENSHOTS;
  if (!output) return;
  const previous=page.viewportSize();
  for (const [width,height] of [[1920,1080],[1440,900],[1280,800],[768,1024],[390,844]]) {
    const folder=join(output,String(width));
    await mkdir(folder,{recursive:true});
    await page.setViewportSize({width,height});
    await page.screenshot({path:join(folder,name+'.png'),animations:'disabled'});
  }
  if(previous) await page.setViewportSize(previous);
}

test('landing, dashboard and strategy states navigate on narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 842 });
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Your capital. Your possibilities.'})).toBeVisible();
  await page.getByRole('link', { name: 'Launch app' }).click();
  await expect(page.getByRole('heading', { name: 'Earn', level:1 })).toBeVisible();
  await expect(page.getByRole('region',{name:'Planned Mainnet vaults'})).toBeVisible();
  await page.getByRole('button', { name: 'Toggle navigation' }).click();
  await page.getByRole('link', { name: 'Markets', exact: true }).click();
  await page.getByRole('link', { name: 'Strategy & risk' }).click();
  await expect(page.getByRole('heading', { name: 'Strategies' })).toBeVisible();
  await expect(page.getByText('Mainnet allocation is closed.', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading',{name:'Vault strategy eligibility'})).toBeVisible();
  expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(390);
});

test('injected development wallet creates, wraps, partially withdraws and exits on Anvil', async ({ page, request }) => {
  test.skip(process.env.E2E_LOCAL !== '1', 'Run with E2E_LOCAL=1 and a freshly deployed local fork');
  test.setTimeout(120_000);
  const rpcUrl = 'http://127.0.0.1:8545';
  const rpc = async (method: string, params: unknown[] = []) => {
    const result = await (await request.post(rpcUrl, { data: { jsonrpc: '2.0', id: 1, method, params } })).json();
    if (result.error) throw Error(method + ': ' + result.error.message);
    return result.result;
  };
  const accounts: string[] = await rpc('eth_accounts');
  const account = accounts[3];
  if (!account) throw Error('Anvil test account unavailable');
  await rpc('anvil_setBalance', [account, '0x56bc75e2d63100000']);
  await page.addInitScript(({ address, url }) => {
    const callbacks = new Map<string, Set<(value: unknown) => void>>();
    let chainId = '0x1863d';
    const provider = {
      isMetaMask: true,
      request: async ({ method, params }: {method: string; params?: unknown[]}) => {
        if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [address];
        if (method === 'eth_chainId') return chainId;
        if (method === 'wallet_switchEthereumChain') {
          chainId = (params?.[0] as {chainId: string}).chainId;
          callbacks.get('chainChanged')?.forEach(callback => callback(chainId));
          return null;
        }
        if (method === 'wallet_requestPermissions') throw Object.assign(Error('Unsupported'), { code: 4200 });
        if (method === 'eth_sendTransaction' && chainId !== '0x7a69') throw Error('Test provider only sends to the local fork');
        const response = await fetch(url, {method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:params ?? []})});
        const data = await response.json();
        if (data.error) throw Object.assign(Error(data.error.message), data.error);
        return data.result;
      },
      on(event: string, callback: (value: unknown) => void) {
        const bucket = callbacks.get(event) ?? new Set();
        bucket.add(callback);
        callbacks.set(event, bucket);
      },
      removeListener(event: string, callback: (value: unknown) => void) { callbacks.get(event)?.delete(callback); },
    };
    Object.assign(window, { ethereum: provider });
  }, { address: account, url: rpcUrl });

  await page.goto('/create');
  await page.getByRole('button', { name: 'Connect wallet' }).click();
  await captureDialog(page,'wallet-dialog');
  await page.getByRole('button', { name: 'Continue with wallet' }).click();
  await page.getByRole('button', { name: 'Switch network' }).click();
  await page.getByRole('combobox', { name: 'Vault asset' }).selectOption('1');
  await page.getByRole('button', { name: 'Review vault creation' }).click();
  await captureDialog(page,'transaction-dialog');
  await page.getByRole('button', { name: 'Simulate and sign' }).click();
  await expect(page.getByText('Confirmed on the local Elysium fork.')).toBeVisible({timeout:30000});
  await page.getByRole('link', { name: 'Manage existing vault' }).click({timeout:30000});
  await page.getByRole('checkbox', { name: 'Use native HYPE' }).check();
  await page.getByRole('textbox', { name: 'Amount' }).fill('1');
  await page.getByRole('button', { name: 'Review transaction' }).click();
  await page.getByRole('button', { name: 'Simulate and sign' }).click();
  await expect(page.getByText('Available to withdraw 1 WHYPE')).toBeVisible({timeout:30000});
  await page.getByRole('combobox', { name: 'Operation' }).selectOption('withdraw');
  await page.getByRole('textbox', { name: 'Amount' }).fill('1.01');
  await page.getByRole('button', { name: 'Review transaction' }).click();
  await expect(page.getByText('Amount exceeds available withdrawal liquidity.')).toBeVisible();
  await expect(page.getByLabel('Transaction preview')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Amount' }).fill('0.25');
  await page.getByRole('button', { name: 'Review transaction' }).click();
  await page.getByRole('button', { name: 'Simulate and sign' }).click();
  await expect(page.getByText('Available to withdraw 0.75 WHYPE')).toBeVisible({timeout:30000});
  await page.getByRole('combobox', { name: 'Operation' }).selectOption('all');
  await page.getByRole('button', { name: 'Review transaction' }).click();
  await page.getByRole('button', { name: 'Simulate and sign' }).click();
  await expect(page.getByText('Available to withdraw 0 WHYPE')).toBeVisible({timeout:30000});
  await page.getByRole('link', {name:'Transaction history'}).click();
  await expect(page.getByRole('row')).toHaveCount(4, {timeout:30000});

  const wrapped = mainnet.assets.find(asset => asset.symbol === 'WHYPE')!.address;
  const wrapHash = await rpc('eth_sendTransaction', [{ from: account, to: wrapped, data: '0xd0e30db0', value: '0x6f05b59d3b20000', gas: '0x30d40' }]);
  await expect.poll(async () => (await rpc('eth_getTransactionReceipt', [wrapHash]))?.status).toBe('0x1');
  await page.goto('/portfolio');
  await page.getByRole('combobox', { name: 'Vault asset' }).selectOption('1');
  await page.getByRole('link', { name: 'Deposit or withdraw' }).click();
  await page.getByRole('combobox', { name: 'Operation' }).selectOption('deposit');
  await page.getByRole('checkbox', { name: 'Use native HYPE' }).uncheck();
  await page.getByRole('textbox', { name: 'Amount' }).fill('0.5');
  await page.getByRole('button', { name: 'Review transaction' }).click();
  await expect(page.getByText('Your wallet may also request an exact-token allowance.', {exact:false})).toBeVisible();
  await captureDialog(page,'approval-dialog');
  await page.getByRole('button', { name: 'Simulate and sign' }).click();
  await expect(page.getByText('Available to withdraw 0.5 WHYPE')).toBeVisible({timeout:30000});
  await page.getByRole('link',{name:'Settings'}).click();
  await page.getByRole('textbox',{name:'Executor address'}).fill(accounts[4]);
  await page.getByRole('button',{name:'Review executor authorization'}).click();
  await page.getByRole('button',{name:'Simulate and sign'}).click();
  const revoke = page.getByRole('button',{name:'Revoke executor'});
  await expect(revoke).toBeEnabled();
  await revoke.click();
  await page.getByRole('button',{name:'Simulate and sign'}).click();
  await expect(revoke).toBeDisabled();
  await page.getByRole('navigation',{name:'Primary'}).getByRole('link',{name:'Portfolio'}).click();
  await page.getByRole('link',{name:'Emergency withdrawal'}).click();
  await expect(page.getByText('Available idle 0.5 WHYPE')).toBeVisible();
});
