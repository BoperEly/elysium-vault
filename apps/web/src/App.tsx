import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useConnect, useConnection, useConnectors, useDisconnect, usePublicClient, useSwitchChain, useWalletClient } from 'wagmi';
import { erc20Abi, encodeFunctionData, formatUnits, isAddress, keccak256, parseAbi, zeroAddress, type Address, type Hex, type Hash } from 'viem';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { developmentChainId, localDeployment, mainnet } from '@elysium/config';
import { parseAmount, personalVaultAbi, readVault, vaultFactoryAbi } from '@elysium/sdk';
import type { Protocol } from '@elysium/shared';
import { releaseMode, testnetChain, testnetAssets, testnetDeployment } from './release';
import { verifyTestnetAsset } from '../../../packages/config/src/testnet-assets';
const LendingMarkets=lazy(()=>import('./LendingMarkets').then(m=>({default:m.LendingMarkets})));
const YieldDiscovery=lazy(()=>import('./YieldDiscovery').then(m=>({default:m.YieldDiscovery})));
import protocolData from '../../../deployments/protocols.json';
import { LoadingSkeleton } from './design-system/components';

export const mode = import.meta.env.DEV
  ? releaseMode(import.meta.env.VITE_MODE, true, window.location.hostname)
  : import.meta.env.VITE_MODE === 'testnet' ? 'testnet' : 'beta';
export const localMode = mode === 'local';
const testnetMode=import.meta.env.VITE_PUBLIC_BETA !== '1' && mode==='testnet';
const betaMode=mode==='beta';
const hostedBeta = betaMode && import.meta.env.VITE_PUBLIC_BETA === '1';
const chainId = localMode ? developmentChainId : testnetMode && testnetChain ? testnetChain.id : mainnet.chainId;
const vaultAssets=testnetMode ? testnetAssets : mainnet.assets;
const repo='https://github.com/BoperEly/elysium-vault';
const releaseAbi=parseAbi(['function reviewer() view returns (address)','function wrappedNative() view returns (address)',
  'function cap(address) view returns (uint256)','function guardian() view returns (address)','function paused() view returns (bool)']);
const brand = import.meta.env.VITE_BRAND_NAME || 'Elysium Vault';
const protocols = protocolData as Protocol[];
const groups = [
  { title: 'Workspace', pages: [['overview', 'Overview', '▦'], ['explore', 'Explore vaults', '◇'], ['vaults', 'My vaults', '▤'], ['create', 'Create vault', '+']] },
  { title: 'Intelligence', pages: [['strategies', 'Strategies', '◎'], ['analytics', 'Analytics', '⌁'], ['history', 'Transaction history', '↔']] },
  { title: 'Resources', pages: [['security', 'Security & risk', '⬡'], ['docs', 'Documentation', '≡'], ['settings', 'Settings', '⚙']] },
];
const titles = Object.fromEntries(groups.flatMap(group => group.pages.map(([id, title]) => [id, title])));
const getRoute = () => window.location.hash.slice(1) || 'landing';
const short = (value: string) => value.slice(0, 6) + '…' + value.slice(-4);
const errorText = (error: unknown) => error && typeof error === 'object' && 'shortMessage' in error
  ? String(error.shortMessage) : error instanceof Error ? error.message : 'Operation failed.';

function Glyph({ children }: { children: ReactNode }) {
  return <span aria-hidden="true" className="glyph">{children}</span>;
}

export function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className="metric"><span>{label}</span><strong>{value}</strong>{hint && <small>{hint}</small>}</div>;
}

export function App() {
  const [route, setRoute] = useState(getRoute);
  const [menu, setMenu] = useState(false);
  const [assetIndex, setAssetIndex] = useState(0);
  const [amount, setAmount] = useState('');
  const [native, setNative] = useState(false);
  const [action, setAction] = useState<'deposit' | 'withdraw' | 'all'>('deposit');
  const [transaction, setTransaction] = useState('');
  const [hash, setHash] = useState<Hash>();
  const [pending, setPending] = useState(false);
  const [executorInput, setExecutorInput] = useState('');
  const [emergencyMinimum, setEmergencyMinimum] = useState('');
  const [uncertain, setUncertain] = useState<Hash>();
  const sending = useRef(false);
  const [confirm, setConfirm] = useState<null | 'create' | 'fund' | 'revoke' | 'authorize' | 'emergency'>(null);
  const asset = vaultAssets[assetIndex];
  const { address, chainId: walletChain } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();
  const switchChain = useSwitchChain();
  const rpc = usePublicClient({ chainId });
  const wallet = useWalletClient({ chainId });

  useEffect(() => {
    const listener = () => {
      setRoute(getRoute());
      setMenu(false);
      setConfirm(null);
      document.querySelector('main')?.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
  }, []);

  const deployment = useQuery({
    queryKey: ['deployment',mode],
    enabled: !betaMode && Boolean(rpc),
    refetchInterval: testnetMode && testnetDeployment ? 30_000 : false,
    queryFn: async () => {
      if (import.meta.env.VITE_PUBLIC_BETA !== '1' && testnetMode) {
        const verified = testnetDeployment;
        if (!verified) throw Error('Testnet vault deployment is awaiting owner approval.');
        if (await rpc!.getChainId()!==99801) throw Error('Unexpected testnet chain.');
        const blockNumber=await rpc!.getBlockNumber();
        const contracts:[Address,string][]=[
          [verified.factory,verified.factoryHash],[verified.assetRegistry,verified.assetRegistryHash],
          [verified.strategyRegistry,verified.strategyRegistryHash],
        ];
        await Promise.all([...contracts.map(async ([address,expected])=>{
          const code=await rpc!.getCode({address,blockNumber});
          if (!code || keccak256(code)!==expected) throw Error('Testnet runtime fingerprint mismatch.');
        }),...testnetAssets.map(asset=>verifyTestnetAsset(rpc!,asset,blockNumber))]);
        const deployments = [
          { address:verified.factory, hash:verified.factoryTx }, { address:verified.assetRegistry, hash:verified.assetRegistryTx },
          { address:verified.strategyRegistry, hash:verified.strategyRegistryTx },
        ];
        await Promise.all(deployments.map(async ({address,hash})=>{
          const receipt=await rpc!.getTransactionReceipt({hash});
          if (receipt.status!=='success' || receipt.contractAddress?.toLowerCase()!==address.toLowerCase() ||
            receipt.from.toLowerCase()!==verified.guardian.toLowerCase() || receipt.blockNumber>BigInt(verified.deploymentBlock) ||
            (address===verified.factory && receipt.blockNumber!==BigInt(verified.deploymentBlock))) {
            throw Error('A testnet deployment receipt does not match the approved manifest.');
          }
        }));
        const [assets,strategies,creation,reviewer,wrapper,assetGuardian,strategyGuardian,...caps]=await Promise.all([
          rpc!.readContract({address:verified.factory,abi:vaultFactoryAbi,functionName:'assets'}),
          rpc!.readContract({address:verified.factory,abi:vaultFactoryAbi,functionName:'strategies'}),
          rpc!.readContract({address:verified.factory,abi:vaultFactoryAbi,functionName:'creationEnabled'}),
          rpc!.readContract({address:verified.strategyRegistry,abi:releaseAbi,functionName:'reviewer'}),
          rpc!.readContract({address:verified.assetRegistry,abi:releaseAbi,functionName:'wrappedNative'}),
          rpc!.readContract({address:verified.assetRegistry,abi:releaseAbi,functionName:'guardian'}),
          rpc!.readContract({address:verified.strategyRegistry,abi:releaseAbi,functionName:'guardian'}),
          ...testnetAssets.map(item=>rpc!.readContract({address:verified.assetRegistry,abi:releaseAbi,functionName:'cap',args:[item.address]})),
        ]);
        if (!creation || assets!==verified.assetRegistry || strategies!==verified.strategyRegistry || reviewer!==zeroAddress ||
          wrapper!==testnetAssets.find(item=>item.symbol==='WHYPE')?.address || assetGuardian!==verified.guardian ||
          strategyGuardian!==verified.guardian || caps.some((cap,i)=>cap!==(testnetAssets[i].symbol==='WHYPE'?10n*10n**18n:1000n*10n**6n))) {
          throw Error('Testnet factory configuration is not approved.');
        }
        return verified;
      }
      if (!import.meta.env.DEV || !localMode) throw Error('Local vaults require the development server.');
      const response = await fetch('/local.json', { cache: 'no-store' });
      if (!response.ok || !response.headers.get('Content-Type')?.includes('json')) throw Error('Local deployment manifest is missing.');
      const result = localDeployment(await response.json());
      if (await rpc!.getChainId() !== chainId || !await rpc!.getCode({ address: result.factory })) throw Error('Local factory could not be verified.');
      const [assets, strategies, enabled] = await Promise.all([
        rpc!.readContract({ address: result.factory, abi: vaultFactoryAbi, functionName: 'assets' }),
        rpc!.readContract({ address: result.factory, abi: vaultFactoryAbi, functionName: 'strategies' }),
        rpc!.readContract({ address: result.factory, abi: vaultFactoryAbi, functionName: 'creationEnabled' }),
      ]);
      if (assets !== result.assetRegistry || strategies !== result.strategyRegistry || !enabled) throw Error('Local manifest does not match the factory.');
      return result;
    },
  });
  const network = useQuery({
    queryKey: ['network', chainId], enabled: hostedBeta || Boolean(rpc), refetchInterval: 15000,
    queryFn: async () => {
      if (hostedBeta) {
        const endpoint = new URL('/network', import.meta.env.VITE_DISCOVERY_API);
        const response = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw Error('Elysium network status is unavailable.');
        const data = await response.json();
        if (data.chainId !== chainId || !['connected','stale'].includes(data.status) || !/^\d+$/.test(data.block) ||
          !Number.isSafeInteger(data.timestamp) || data.timestamp > Date.now()/1000+5) {
          throw Error('Elysium network status is unverified.');
        }
        return { number: BigInt(data.block), timestamp: BigInt(data.timestamp), stale:data.status==='stale' || Date.now()/1000-data.timestamp>120 };
      }
      const [id, block] = await Promise.all([rpc!.getChainId(), rpc!.getBlock()]);
      if (id !== chainId) throw Error('RPC chain identity mismatch.');
      if (!localMode && Math.abs(Date.now() / 1000 - Number(block.timestamp)) > 120) throw Error('The RPC tip is stale.');
      return { number: block.number, timestamp: block.timestamp, stale:false };
    },
  });
  const vault = useQuery({
    queryKey: ['vault', address, asset.address, deployment.data?.factory], enabled: Boolean(rpc && address && deployment.data),
    queryFn: () => readVault(rpc!, deployment.data!.factory, address!, asset),
    refetchInterval: 10000,
  });
  const registryPause = useQuery({
    queryKey:['testnet-pause',deployment.data?.assetRegistry],
    enabled:testnetMode && Boolean(rpc && deployment.data),
    queryFn:()=>rpc!.readContract({address:deployment.data!.assetRegistry,abi:releaseAbi,functionName:'paused'}),
    refetchInterval:15000,
  });
  const records = useQuery({
    queryKey: ['history', vault.data?.address, vault.data?.blockNumber.toString()],
    enabled: Boolean(rpc && vault.data),
    queryFn: async () => {
      const names = testnetMode ? ['Deposited','Withdrawn','ExecutorSet'] : ['Deposited','Withdrawn'];
      const events = personalVaultAbi.filter(event => event.type === 'event' && names.includes(event.name));
      const current = vault.data!.blockNumber;
      const windowStart = current > 1999n ? current - 1999n : 0n;
      const deployedAt = BigInt(deployment.data!.deploymentBlock);
      const fromBlock = deployedAt > windowStart ? deployedAt : windowStart;
      if (fromBlock > current) return [];
      const logs = await rpc!.getLogs({ address: vault.data!.address, events, fromBlock, toBlock: current, strict: true });
      let total = 0n;
      return logs.map(log => {
        const args = log.args as { assets?: bigint; executor?:Address };
        if (args.assets!==undefined) total += log.eventName === 'Deposited' ? args.assets : -args.assets;
        return { block: String(log.blockNumber), hash: log.transactionHash, index: log.logIndex,
          event: log.eventName, value: Number(formatUnits(total, asset.decimals)), amount: args.assets, executor:args.executor };
      });
    },
  });
  const performance = useQuery({
    queryKey: ['performance', vault.data?.address, vault.data?.blockNumber.toString()],
    enabled: route === 'analytics' && Boolean(rpc && vault.data && deployment.data),
    queryFn: async () => {
      const current = vault.data!.blockNumber;
      const deployedAt = BigInt(deployment.data!.deploymentBlock);
      const fromBlock = current > deployedAt + 1999n ? current - 1999n : deployedAt;
      const events = personalVaultAbi.filter(event => event.type === 'event' && ['Exited','PartiallyExited','Claimed'].includes(event.name));
      const logs = await rpc!.getLogs({address:vault.data!.address,events,fromBlock,toBlock:current,strict:true});
      let net = 0n;
      return logs.map(log => {
        const args = log.args as { assets?: bigint; realizedPnl?: bigint; fee?: bigint };
        net += (args.assets ?? args.realizedPnl ?? 0n) - (args.fee ?? 0n);
        return {block:String(log.blockNumber), pnl:Number(formatUnits(net,asset.decimals))};
      });
    },
  });
  const wrongNetwork = Boolean(address && walletChain !== chainId);
  const ready = Boolean(!betaMode && deployment.data && !deployment.isError && address && !wrongNetwork && rpc && wallet.data &&
    network.isSuccess && !network.isError && !uncertain && Date.now() - network.dataUpdatedAt < 45000);
  const depositBlocked = testnetMode && (registryPause.data!==false || registryPause.isError);
  const showAmount = (value?: bigint) => value === undefined ? '—' : formatUnits(value, asset.decimals) + ' ' + asset.symbol;

  async function execute() {
    if (!ready || !confirm || sending.current || pending || !rpc || !address || !wallet.data || !deployment.data) return;
    const operation = confirm;
    sending.current = true;
    let submitted: Hash | undefined;
    setPending(true);
    setConfirm(null);
    setHash(undefined);
    setTransaction('Simulating transaction…');
    try {
      if (testnetMode) {
        const current=await deployment.refetch();
        if (current.isError || current.data?.factory!==deployment.data.factory) throw Error('Testnet deployment verification failed.');
        if (operation==='fund' && action==='deposit' &&
          await rpc.readContract({address:current.data.assetRegistry,abi:releaseAbi,functionName:'paused'})) {
          throw Error('Deposits are paused. The owner can still withdraw idle test assets.');
        }
      }
      const user = address;
      const signer = wallet.data;
      const simulate = async (to: Address, data: Hex, value?: bigint) => {
        if (await rpc.getChainId() !== chainId || await signer.getChainId() !== chainId) throw Error('Wallet or RPC is on the wrong network.');
        const request = { to, data, value, account: user };
        await rpc.call(request);
        const gas = await rpc.estimateGas(request);
        setTransaction('Estimated gas ' + gas.toLocaleString() + '. Verify the transaction in your wallet.');
        const tx = await signer.sendTransaction({ ...request, gas: gas * 12n / 10n, chain: signer.chain });
        submitted = tx;
        setHash(tx);
        setTransaction('Waiting for on-chain confirmation…');
        const receipt = await rpc.waitForTransactionReceipt({ hash: tx, timeout: 60000 });
        submitted = undefined;
        if (receipt.transactionHash.toLowerCase() !== tx.toLowerCase()) throw Error('The transaction was replaced. Review the replacement in your wallet.');
        if (receipt.status !== 'success') throw Error('The transaction reverted on-chain.');
        return tx;
      };

      if (operation === 'create') {
        await simulate(deployment.data.factory, encodeFunctionData({ abi: vaultFactoryAbi, functionName: 'createVault', args: [asset.address] }));
      } else {
        const target = vault.data?.address;
        if (!target) throw Error('Create a personal vault for this asset first.');
        if (operation === 'revoke' || operation === 'authorize') {
          const next = operation === 'revoke' ? zeroAddress : executorInput.trim();
          if (!isAddress(next)) throw Error('Enter a valid executor address.');
          await simulate(target, encodeFunctionData({ abi: personalVaultAbi, functionName: 'setExecutor', args: [next] }));
          setExecutorInput('');
        } else if (operation === 'emergency') {
          const floor = emergencyMinimum.trim() === '0' ? 0n : parseAmount(emergencyMinimum, asset.decimals);
          const tip = await rpc.getBlock();
          await simulate(target, encodeFunctionData({abi:personalVaultAbi,functionName:'emergencyExit',args:[floor,tip.timestamp+300n]}));
        } else if (action === 'all') {
          await simulate(target, encodeFunctionData({ abi: personalVaultAbi, functionName: 'withdrawAll', args: [native] }));
        } else {
          const units = parseAmount(amount, asset.decimals);
          if (action === 'withdraw') {
            if (!vault.data || units > vault.data.available) throw Error('Amount exceeds available withdrawal liquidity.');
            await simulate(target, encodeFunctionData({ abi: personalVaultAbi, functionName: 'withdraw', args: [units, native] }));
          } else if (native) {
            if (await rpc.getBalance({ address: user }) <= units) throw Error('Leave enough HYPE to pay for gas.');
            await simulate(target, encodeFunctionData({ abi: personalVaultAbi, functionName: 'depositNative' }), units);
          } else {
            const params = { address: asset.address, abi: erc20Abi } as const;
            const [balance, allowance] = await Promise.all([
              rpc.readContract({ ...params, functionName: 'balanceOf', args: [user] }),
              rpc.readContract({ ...params, functionName: 'allowance', args: [user, target] }),
            ]);
            if (balance < units) throw Error('Insufficient wallet token balance.');
            if (allowance !== units) {
              await simulate(asset.address, encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [target, units] }));
              const approved = await rpc.readContract({ ...params, functionName:'allowance', args:[user,target] });
              if (approved!==units) throw Error('The confirmed token allowance does not match the deposit.');
            }
            await simulate(target, encodeFunctionData({ abi: personalVaultAbi, functionName: 'deposit', args: [units] }));
          }
        }
      }
      setTransaction(testnetMode?'Confirmed on Elysium Testnet.':'Confirmed on the local Elysium fork.');
      setAmount('');
    } catch (error) {
      if (submitted) {
        setUncertain(submitted);
        setTransaction('A transaction was submitted but its receipt could not be confirmed. Check its status before continuing.');
      } else setTransaction(errorText(error));
    } finally {
      sending.current = false;
      setPending(false);
      await vault.refetch();
      if (vault.data) await records.refetch();
    }
  }

  async function checkReceipt() {
    if (!rpc || !uncertain) return;
    try {
      const receipt = await rpc.getTransactionReceipt({hash:uncertain});
      setUncertain(undefined);
      setTransaction(receipt.status === 'success' ? 'Transaction confirmed. Review the vault state before resuming.' : 'The submitted transaction reverted.');
      await vault.refetch();
    } catch {
      setTransaction('Receipt unavailable. Review your wallet activity and check again before retrying.');
    }
  }

  function previewFunding(event: FormEvent) {
    event.preventDefault();
    if (!ready || !vault.data || (action==='deposit' && depositBlocked)) return;
    try {
      if (action === 'withdraw' && parseAmount(amount, asset.decimals) > vault.data.available) {
        throw Error('Amount exceeds available withdrawal liquidity.');
      }
      if (action === 'all' && (vault.data.activeAdapter !== zeroAddress || vault.data.available === 0n)) {
        throw Error('Withdraw all requires a closed position and a positive available balance.');
      }
      if (action === 'deposit') parseAmount(amount, asset.decimals);
      setConfirm('fund');
    } catch (error) {
      setTransaction(errorText(error));
    }
  }

  function assetPicker() {
    return <label className="field">Vault asset<select aria-label="Vault asset" value={assetIndex} onChange={event => {
      setAssetIndex(Number(event.target.value)); setNative(false); setAmount(''); setConfirm(null);
    }}>{vaultAssets.map((token, index) => <option key={token.address} value={index}>{token.symbol}</option>)}</select></label>;
  }

  const walletActions = betaMode ? <a className="button secondary" href={repo}>Source code</a> : address
    ? <><span className="account" title={address}>{short(address)}</span><button className="button secondary" onClick={() => disconnect.mutate({})}>Disconnect</button></>
    : <button className="button primary" disabled={connect.isPending || connectors.length === 0}
      onClick={() => connect.mutate({ connector: connectors.find(item => item.id !== 'injected') ?? connectors[0] })}>
      {connect.isPending ? 'Connecting…' : 'Connect wallet'}</button>;

  const online = network.isSuccess && !network.isError && !network.data?.stale;
  const lastUpdate = online ? new Date(network.dataUpdatedAt).toLocaleTimeString() : '—';
  const networkLabel = localMode ? 'Local fork' : testnetMode ? 'Testnet 99801' : 'Mainnet Read-Only';
  const notice = betaMode ? 'Vault transactions are disabled on mainnet.' : deployment.error ? errorText(deployment.error) :
    !address ? testnetMode ? 'Connect a dedicated testnet wallet to manage a test vault.' : 'Connect a local development wallet to manage a vault.' : '';
  const status = <>
    {wrongNetwork && <div className="notice warn">Your wallet is on a different network. <button className="button secondary" onClick={() => switchChain.mutate({ chainId })}>Switch network</button></div>}
    {(!online && network.isError) && <div className="notice warn">RPC unavailable. Live data and transactions are paused. <button className="text-button" onClick={() => void network.refetch()}>Retry</button></div>}
    {network.data && (network.data.stale || Date.now() - network.dataUpdatedAt > 45000) &&
      <div className="notice warn">Network data may be stale. Last verified block {network.data.number.toLocaleString()}.</div>}
    {connect.error && <div role="alert" className="notice warn">{errorText(connect.error)} Open this page in a browser with an injected wallet.</div>}
    {switchChain.error && <div role="alert" className="notice warn">{errorText(switchChain.error)}</div>}
    {vault.error && <div role="alert" className="notice warn">{errorText(vault.error)}</div>}
  </>;

  const history = records.data ?? [];
  const metrics = <div className="metrics">
    <Metric label="Portfolio value" value={showAmount(vault.data?.position[0] ? vault.data.available + vault.data.position[1] : undefined)} hint="Per selected asset" />
    <Metric label="Total deposits" value={showAmount(vault.data?.deposited)} />
    <Metric label="Idle balance" value={showAmount(vault.data?.idle)} />
    <Metric label="Available to withdraw" value={showAmount(vault.data?.available)} />
    <Metric label="Strategy allocation" value={showAmount(vault.data?.position[0] ? vault.data.position[1] : undefined)} />
    <Metric label="Realized PnL" value={showAmount(vault.data?.realized)} />
    <Metric label="Unrealized PnL" value={showAmount(vault.data?.position[0] ? vault.data.position[2] : undefined)} />
    <Metric label="Net APY" value="—" hint="Requires an active strategy and measured history" />
  </div>;
  const chart = <section className="panel chart" aria-label="Net deposit history"><div className="panel-title"><div><h2>Net deposit history</h2><p>Deposits and withdrawals in the latest 2,000 blocks</p></div><span className="pill">{asset.symbol}</span></div>
    {records.isError ? <div className="empty">History unavailable. <button className="text-button" onClick={() => void records.refetch()}>Retry</button></div> :
      history.length ? <ResponsiveContainer width="100%" height={245}><AreaChart data={history} margin={{ top: 18, left: 0, right: 16, bottom: 8 }}>
        <XAxis dataKey="block" tick={{ fill: '#8fa49a', fontSize: 11 }} minTickGap={32} /><YAxis tick={{ fill: '#8fa49a', fontSize: 11 }} />
        <Tooltip contentStyle={{ background: '#141E1A', border: '1px solid #33473e' }} />
        <Area name={'Net flow · ' + asset.symbol} type="monotone" dataKey="value" stroke="#83e8bd" fill="#29493c" />
      </AreaChart></ResponsiveContainer> : <div className="empty"><span className="empty-icon"><Glyph>⌁</Glyph></span><strong>No vault activity to chart</strong><p>Confirmed deposits and withdrawals will appear here.</p></div>}
  </section>;

  let body: ReactNode;
  if (route === 'landing') body = <>
    <section className="hero"><div className="hero-emblem" aria-hidden="true"><i /><i /><i /><span>◇</span></div>
      <div className="hero-copy"><span className="eyebrow"><i /> KINETIQ ELYSIUM</span><h1>Your assets.<br /><em>Your vault.</em></h1>
      <p>Owner-controlled personal vaults for USDC and wrapped HYPE. See what is idle, what is allocated, and what you can withdraw.</p>
      <div className="actions"><a className="button primary" href="#overview">Open dashboard <Glyph>↗</Glyph></a><a className="button secondary" href="#security">Security & risk</a></div></div>
    </section>
    <section className="landing-grid"><Metric label="Supported deposit assets" value="USDC · WHYPE" hint={testnetMode?'Verified test assets':'Canonical Elysium assets'} />
      <Metric label="Network" value={networkLabel} hint={online ? 'RPC connected' : 'Waiting for RPC'} />
      <Metric label="Yield strategies" value="Disabled" hint="Pending integration review" /></section>
    </>;
  else if (route === 'overview' || route === 'analytics') body = <>
    <div className="overview-head"><p>Inspect balances and confirmed activity by deposit asset.</p>{assetPicker()}</div>
    {notice && <div className="notice">{notice}</div>}{metrics}{chart}
    {route === 'analytics' && <section className="panel chart"><h2>Realized strategy performance</h2>
      <p>Net realized proceeds minus cost and assessed fees across position events in the latest 2,000 blocks.</p>
      {performance.isError ? <div className="empty">Strategy history unavailable. <button className="text-button" onClick={() => void performance.refetch()}>Retry strategy history</button></div> :
        performance.isFetching && performance.data === undefined && vault.data ? <LoadingSkeleton lines={3} label="Loading confirmed strategy events" /> : performance.data?.length ?
        <ResponsiveContainer width="100%" height={245}><AreaChart data={performance.data}>
          <XAxis dataKey="block" /><YAxis /><Tooltip /><Area dataKey="pnl" name={'Realized ' + asset.symbol} stroke="#83e8bd" fill="#29493c" />
        </AreaChart></ResponsiveContainer> : <div className="empty">No realized strategy events in this window.</div>}
    </section>}
    {route === 'overview' && <div className="panel link-panel"><div><h2>Protocol availability</h2><p>Verified contract deployments and current strategy status.</p></div><a className="button secondary" href="#strategies">Explore strategies <Glyph>↗</Glyph></a></div>}
    </>;
  else if (route === 'explore' || route === 'vaults') body = <><div className="notice">{notice || (testnetMode
    ? 'Each wallet has one vault per test asset on Elysium Testnet.' : 'Each wallet has one vault per deposit asset on the local fork.')}</div>
    <div className="overview-head"><p>Personal vaults</p>{assetPicker()}</div>
    <section className="panel link-panel"><div><h2>{asset.symbol} personal vault</h2><p>{vault.data?.address ?? 'No vault address is available for this wallet and asset.'}</p></div>
      {vault.data ? <a className="button primary" href="#fund">Deposit or withdraw</a> : <a className="button secondary" href="#create">Create vault</a>}</section>
    </>;
  else if (route === 'create') body = <section className="panel form-panel"><h2>Open a personal vault</h2><p>Create one vault for the selected asset. The connected address becomes its immutable owner.</p>
    {notice && <div className="notice">{notice}</div>}{assetPicker()}
    <button className="button primary" disabled={!ready || pending || Boolean(vault.data) || vault.isFetching} onClick={() => setConfirm('create')}>Review vault creation</button>
    {vault.data && <a className="text-button" href="#fund">Manage existing vault</a>}</section>;
  else if (route === 'fund') body = <section className="panel form-panel"><h2>Manage availability</h2><p>{vault.data?.address ?? notice ?? 'Select a vault.'}</p>{assetPicker()}
    <form onSubmit={previewFunding}>
      <label className="field">Operation<select aria-label="Operation" value={action} onChange={event => {
        const next = event.target.value;
        if (next === 'deposit' || next === 'withdraw' || next === 'all') setAction(next);
      }}><option value="deposit">Deposit</option><option value="withdraw">Withdraw</option><option value="all">Withdraw all</option></select></label>
      {action !== 'all' && <label className="field">Amount<input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0.00" /></label>}
      {asset.symbol === 'WHYPE' && <label className="check"><input type="checkbox" checked={native} onChange={event => setNative(event.target.checked)} /> Use native HYPE</label>}
      <p>Available to withdraw {showAmount(vault.data?.available)}</p>
      {testnetMode && registryPause.data===true && <p role="status">Deposits are paused. The owner can still withdraw idle test assets.</p>}
      <button className="button primary" disabled={!ready || !vault.data || pending || (action==='deposit' && depositBlocked)}>Review transaction</button>
    </form></section>;
  else if (route === 'strategies' && testnetMode) body = <div className="notice">Yield strategies are disabled on testnet. Verified deposits remain idle.</div>;
  else if (route === 'strategies') body = <><div className="notice">Production strategies are disabled. The experimental Kinlend supply adapter is available for fork testing.</div>
    <Suspense fallback={<p>Loading market analytics…</p>}><YieldDiscovery /><LendingMarkets /></Suspense><section className="protocol-list">{protocols.map(protocol => <article className="panel protocol" key={protocol.name}>
      <div className="panel-title"><div><h2>{protocol.name}</h2><p>{protocol.deployment}</p></div><span className="pill">Disabled</span></div>
      <p>{protocol.oracle}</p><p>{protocol.withdrawal}</p>
      {protocol.abiSource && <a className="text-button" href={protocol.abiSource} target="_blank" rel="noreferrer">Deployment source ↗</a>}
    </article>)}</section></>;
  else if (route === 'history') body = <><div className="overview-head"><p>Confirmed vault events in the latest 2,000 blocks.</p>{assetPicker()}</div>
    <section className="panel">{history.length ? <div className="history"><table><thead><tr><th>Event</th><th>Amount</th><th>Block</th><th>Transaction</th></tr></thead>
      <tbody>{[...history].reverse().map(row => <tr key={row.hash + String(row.index)}><td>{row.executor ? (row.executor===zeroAddress?'Executor revoked':'Executor authorized') : row.event}</td><td>{showAmount(row.amount)}</td><td>{row.block}</td><td title={row.hash}>{short(row.hash)}</td></tr>)}</tbody></table></div> :
      <div className="empty">{records.isError ? 'History unavailable.' : 'No confirmed activity for this vault.'}</div>}</section></>;
  else if (route === 'security') body = <><section className="panel prose"><h2>Custody and strategy risk</h2>
    <p>Only the owner can withdraw. The guardian can pause deposits and new allocations. The factory has no custody of vault balances. A vault remains subject to the deposit token’s controls, and liquidity positions can lose money or become illiquid.</p>
    <p>Allocation stays disabled until price checks, withdrawal liquidity and adapter security are independently reviewed. The current application has not received an independent security audit.</p><a className="text-button" href="#emergency">Emergency withdrawal</a></section><Suspense fallback={<p>Loading risk dashboard…</p>}><YieldDiscovery riskOnly /></Suspense></>;
  else if (route === 'docs') body = <section className="panel prose">{betaMode ? <><h2>Using the public beta</h2><p>Explore blocks, protocol deployments, market observations and screening decisions on Elysium Mainnet. The strategy and risk pages show the source and age of the samples.</p></> : testnetMode ? <><h2>Using Elysium Testnet</h2><p>Use a dedicated wallet on chain 99801. Vault creation becomes available after the approved testnet deployment is verified. The native asset of the test network is test HYPE.</p></> : <><h2>Start with a local fork</h2><p>Run the deployment commands in the repository README. Connect a dedicated development wallet to chain 31337 and create a personal vault. For WHYPE, select native HYPE to wrap on deposit or unwrap on withdrawal.</p></>}
    <h2>Withdraw directly</h2><p>Use the verified vault address, immutable owner and vault ABI. Call withdraw with an amount in base units or withdrawAll after the position is closed. The boolean parameter selects native unwrapping for a WHYPE vault.</p>
    <a className="text-button" href="https://elysium.kinetiq.xyz/docs/connecting-to-elysium" target="_blank" rel="noreferrer">Kinetiq network documentation ↗</a></section>;
  else if (route === 'emergency') body = <section className="panel form-panel"><h2>Emergency withdrawal</h2>
    <p>Idle funds can be withdrawn while deposits are paused. An active position has a separate exit and depends on protocol liquidity.</p>{assetPicker()}
    <p>Available idle {showAmount(vault.data?.available)}</p>
    <a className="button secondary" href="#fund" onClick={() => setAction('withdraw')}>Withdraw available assets</a>
    {vault.data?.activeAdapter && vault.data.activeAdapter !== zeroAddress && <>
      <label className="field">Minimum strategy proceeds ({asset.symbol})<input inputMode="decimal" value={emergencyMinimum} onChange={e=>setEmergencyMinimum(e.target.value)} /></label>
      <p>An emergency exit may realize a loss. A minimum of zero accepts any proceeds. A successful emergency exit also revokes the executor and approved adapter on the local development contract.</p>
      <button className="button secondary" disabled={!ready || pending || !emergencyMinimum.trim()} onClick={()=>setConfirm('emergency')}>Review strategy exit</button>
    </>}
  </section>;
  else if (route === 'settings') body = <section className="panel form-panel"><h2>Network and permissions</h2><p>{networkLabel} · Chain {chainId}</p>{assetPicker()}
    <p>Vault executor {vault.data ? vault.data.executor === zeroAddress ? 'Disabled' : vault.data.executor : 'Unavailable'}</p>
    <p>The owner alone can withdraw, exit positions, or claim strategy rewards. Local allocation requires a separate single-use on-chain permission with an amount cap, minimum shares and an expiry. Revoking or changing the executor clears that permission.</p>
    <label className="field">Executor address<input value={executorInput} onChange={e=>setExecutorInput(e.target.value)} placeholder="0x…" /></label>
    <button className="button secondary" disabled={!ready || !vault.data || !isAddress(executorInput.trim()) || executorInput.trim()===zeroAddress || pending}
      onClick={()=>setConfirm('authorize')}>Review executor authorization</button>
    <button className="button secondary" disabled={!ready || !vault.data || vault.data.executor === zeroAddress || pending} onClick={() => setConfirm('revoke')}>Revoke executor</button>
    <button className="button secondary" disabled={network.isFetching} onClick={() => void network.refetch()}>Refresh network status</button></section>;
  else body = <div className="empty"><strong>Page unavailable</strong><a className="text-button" href="#overview">Return to overview</a></div>;

  const preview = confirm === 'create' ? 'Create a ' + asset.symbol + ' vault owned by ' + address :
    confirm === 'authorize' ? 'Authorize ' + executorInput.trim() + ' for vault ' + vault.data?.address :
    confirm === 'emergency' ? 'Exit the strategy with minimum proceeds of ' + emergencyMinimum + ' ' + asset.symbol :
    confirm === 'revoke' ? 'Revoke executor permissions for ' + vault.data?.address :
    (action === 'all' ? 'Withdraw all available ' + (native ? 'HYPE' : asset.symbol) : (action === 'deposit' ? 'Deposit ' : 'Withdraw ') + amount + ' ' + (native ? 'HYPE' : asset.symbol)) +
    (action === 'deposit' && !native ? '. Your wallet may also request an exact-token allowance.' : '.');

  return <div className="shell">
    <header className="topbar"><a href="#landing" className="brand"><span className="brandmark" aria-hidden="true">◇</span>{brand}</a>
      <div className="top-actions"><span className="pill network"><i className={online ? 'online' : ''} />{networkLabel}</span>{walletActions}
        <button className="button secondary menu" aria-expanded={menu} aria-label="Toggle navigation" onClick={() => setMenu(!menu)}>☰</button></div></header>
    <aside className={'sidebar ' + (menu ? 'open' : '')}><nav aria-label="Primary">{groups.map(group => <div className="nav-group" key={group.title}><h2>{group.title}</h2>
      {group.pages.map(([id, title, icon]) => <a key={id} className={route === id || (route === 'fund' && id === 'vaults') ? 'active' : ''} href={'#' + id} aria-current={route === id ? 'page' : undefined}><Glyph>{icon}</Glyph>{title}</a>)}</div>)}</nav>
      <div className="side-status"><span><i className={online ? 'online' : ''} />{online ? 'RPC connected' : 'RPC unavailable'}</span><small>Block {online ? network.data.number?.toLocaleString() : '—'}</small><small>Updated {lastUpdate}</small></div></aside>
    <main>
      {route !== 'landing' && <div className="page-heading"><span className="eyebrow">ELYSIUM VAULT</span><h1>{route === 'fund' ? 'Deposit & withdraw' : route === 'emergency' ? 'Emergency withdrawal' : titles[route] ?? 'Page unavailable'}</h1></div>}
      {betaMode && <div className="release-labels" aria-label="Public release status"><span>Public Beta</span><span>Mainnet Read-Only</span><span>Production Deposits Disabled</span></div>}
      {testnetMode && <div className="notice" aria-label="Testnet release status"><strong>TESTNET · TEST ASSETS ONLY</strong> · No yield. {testnetDeployment ? 'Use a dedicated test wallet.' : 'Vault deployment is awaiting approval.'}</div>}
      {status}{body}
      {transaction && <section role="status" className="notice tx-state"><span>{transaction}</span>{hash && <code>{hash}</code>}{uncertain && <button className="text-button" onClick={()=>void checkReceipt()}>Check transaction status</button>}</section>}
      {confirm && <section className="panel preview" aria-label="Transaction preview"><h2>Transaction preview</h2><p>{preview}</p><p>Chain {chainId} · {testnetMode ? "Test HYPE gas only" : "Local development gas only"}</p>
        <div className="actions"><button className="button secondary" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="button primary" disabled={!ready || pending} onClick={() => void execute()}>Simulate and sign</button></div></section>}
      <footer><span>{brand}</span><a href={repo}>Public source repository</a></footer>
    </main>
    <nav className="bottom-nav" aria-label="Primary mobile"><nav>
      <a href="#overview" aria-current={route === 'overview' ? 'page' : undefined}>Overview</a>
      <a href="#explore" aria-current={route === 'explore' ? 'page' : undefined}>Explore</a>
      <a href="#vaults" aria-current={route === 'vaults' || route === 'fund' ? 'page' : undefined}>Vaults</a>
      <a href="#analytics" aria-current={route === 'analytics' ? 'page' : undefined}>Analytics</a>
      <a href="#history" aria-current={route === 'history' ? 'page' : undefined}>History</a>
    </nav></nav>
  </div>;
}
