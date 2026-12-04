import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useConnect, useConnection, useConnectors, useDisconnect, usePublicClient, useSwitchChain, useWalletClient } from 'wagmi';
import { BaseError, UserRejectedRequestError, erc20Abi, encodeFunctionData, formatUnits, isAddress, keccak256, parseAbi, zeroAddress, type Address, type Hex, type Hash } from 'viem';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { developmentChainId, localDeployment, mainnet } from '@elysium/config';
import { hasKinlendMainnetRelease, parseAmount, personalVaultAbi, readVault, vaultFactoryAbi } from '@elysium/sdk';
import { releaseMode, testnetChain, testnetAssets, testnetDeployment } from './release';
import { verifyTestnetAsset } from '../../../packages/config/src/testnet-assets';
import { Landing } from './Landing';
import { Dialog, Empty, Skeleton, Value } from './Ui';
import { ProtocolIcon, TokenIcon } from './AssetIcons';
import { VaultProducts } from './VaultProducts';
import { pageTitle, Workspace } from './Workspace';
import { isAppPath, navigate, normalizeRoute, readRoute, routePath } from './routing';
import { formatTitle, homeDescription, publicPages, website } from './siteMetadata';
import { devIdleRelease, idleRelease } from './idleV2';
import { Evle, devEvleRelease, evleRelease } from './Evle';
const YieldDiscovery=lazy(()=>import('./YieldDiscovery').then(m=>({default:m.YieldDiscovery})));
const Borrow=lazy(()=>import('./Borrow').then(m=>({default:m.Borrow})));
const ProductDocs=lazy(()=>import('./ProductDocs').then(m=>({default:m.ProductDocs})));
const FinancialPortfolio=lazy(()=>import('./FinancialPortfolio').then(m=>({default:m.FinancialPortfolio})));
const IdleVaultV2=lazy(()=>import('./IdleVaultV2').then(m=>({default:m.IdleVaultV2})));
const IdleV2Admin=lazy(()=>import('./IdleV2Admin').then(m=>({default:m.IdleV2Admin})));

function MarketCatalog({route,native}:{route:string;native:ReactNode}) {
  const [category,setCategory]=useState('all');
  const borrowing=route==='borrow';
  const tabs=[['all','All markets'],['native','Native Erolend'],['lending','External lending'],
    ...(!borrowing?[['liquidity','Discovery only']]:[])];
  return <div className="market-catalog">
    <div className="market-filters" role="group" aria-label="Market catalog">
      {tabs.map(([value,label])=><button key={value} type="button" aria-pressed={category===value} onClick={()=>setCategory(value)}>{label}</button>)}
    </div>
    {(category==='all'||category==='native')&&native}
    {category!=='native'&&<Suspense fallback={<Skeleton label="Loading market catalog…"/>}>
      {borrowing?<Borrow catalog/>:<YieldDiscovery embedded catalog scope={category==='all'?'':category}/>}
    </Suspense>}
  </div>;
}

export const mode = import.meta.env.DEV
  ? releaseMode(import.meta.env.VITE_MODE, true, window.location.hostname)
  : import.meta.env.VITE_MODE === 'testnet' ? 'testnet' : 'beta';
export const localMode = mode === 'local';
const testnetMode=import.meta.env.VITE_PUBLIC_BETA !== '1' && mode==='testnet';
const betaMode=mode==='beta';
const chainId = localMode ? developmentChainId : testnetMode && testnetChain ? testnetChain.id : mainnet.chainId;
const vaultAssets=testnetMode ? testnetAssets : mainnet.assets;
const repo='https://github.com/erolend/erolend';
const releaseAbi=parseAbi(['function reviewer() view returns (address)','function wrappedNative() view returns (address)',
  'function cap(address) view returns (uint256)','function guardian() view returns (address)','function paused() view returns (bool)']);
const brand = 'Erolend';
const short = (value: string) => value.slice(0, 6) + '…' + value.slice(-4);
const errorText = (error: unknown) => error && typeof error === 'object' && 'shortMessage' in error
  ? String(error.shortMessage) : error instanceof Error ? error.message : 'Operation failed.';
const walletRequestRejected = (error: Error) => error instanceof BaseError &&
  Boolean(error.walk(cause => cause instanceof UserRejectedRequestError));

export function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className="metric"><span>{label}</span><strong><Value>{value}</Value></strong>{hint && <small>{hint}</small>}</div>;
}

export function App() {
  const [route, setRoute] = useState(() => readRoute(betaMode));
  const [legacyLending,setLegacyLending]=useState(()=>new URLSearchParams(window.location.search).get('lending')==='legacy');
  const docsRoute=route==='docs'||route.startsWith('docs/');
  const [menu, setMenu] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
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
  const wallet = useWalletClient({ chainId, query:{enabled:!betaMode||hasKinlendMainnetRelease||Boolean(idleRelease)||Boolean(evleRelease)||devIdleRelease||devEvleRelease} });
  const nativePrimary=Boolean(betaMode&&evleRelease);
  const showLegacy=!nativePrimary||legacyLending;

  useEffect(() => {
    let previousRoute = normalizeRoute(betaMode);
    const listener = () => {
      const nextRoute = normalizeRoute(betaMode);
      setLegacyLending(new URLSearchParams(window.location.search).get('lending')==='legacy');
      if (previousRoute === nextRoute) return;
      previousRoute = nextRoute;
      setRoute(nextRoute);
      setMenu(false);
      setConnectOpen(false);
      setConfirm(null);
      window.scrollTo(0, 0);
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      const href = link?.getAttribute('href');
      if (!link || !href?.startsWith('/') || href.startsWith('//') || link.target || link.hasAttribute('download')) return;
      const url = new URL(href, location.origin);
      if (url.hash || !isAppPath(url.pathname, betaMode)) return;
      event.preventDefault();
      navigate(href);
    };
    window.addEventListener('popstate', listener);
    window.addEventListener('hashchange', listener);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('popstate', listener);
      window.removeEventListener('hashchange', listener);
      document.removeEventListener('click', onClick);
    };
  }, []);

  useEffect(() => {
    const path = routePath(route);
    const article = __EROLEND_DOC_PAGES__[path];
    const [label, description] = publicPages[path] ?? article ?? (docsRoute ? ['Article unavailable', publicPages['/docs'][1]] : [pageTitle(route), homeDescription]);
    document.title = formatTitle(label);
    const url = website + (route === 'unavailable' ? location.pathname : path);
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', url);
    for (const [selector, value] of [
      ['meta[name="description"]', description], ['meta[property="og:url"]', url],
      ['meta[property="og:title"], meta[name="twitter:title"]', document.title],
      ['meta[property="og:description"], meta[name="twitter:description"]', path === '/' ? 'The open capital layer for Elysium.' : description],
    ]) document.querySelectorAll(selector).forEach(meta => meta.setAttribute('content', value));
  }, [docsRoute, route]);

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
    queryKey: ['network', chainId], enabled: !betaMode && Boolean(rpc), refetchInterval: 15000,
    queryFn: async () => {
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

  const assetChain = localMode ? mainnet.chainId : chainId;
  const assetLogo = (asNative=false) => <TokenIcon chainId={assetChain} address={asNative?null:asset.address} />;
  function assetPicker() {
    return <label className="field asset-field">Vault asset
      <span className="asset-input">{assetLogo()}<select aria-label="Vault asset" value={assetIndex} onChange={event => {
        setAssetIndex(Number(event.target.value)); setNative(false); setAmount(''); setConfirm(null);
      }}>{vaultAssets.map((token, index) => <option key={token.address} value={index}>{token.symbol}</option>)}</select></span>
    </label>;
  }

  const discoveredConnectors=connectors.filter(item=>item.id!=='injected');
  const walletOptions=discoveredConnectors.length?discoveredConnectors:connectors;
  const walletActions = address
    ? <><span className="account" title={address}>{short(address)}</span><button className="button secondary" onClick={()=>disconnect.mutate({})}>Disconnect</button></>
    : <button className="button primary" aria-haspopup="dialog" disabled={connect.isPending}
        onClick={()=>setConnectOpen(true)}>{connect.isPending?'Connecting…':'Connect wallet'}</button>;
  const networkLabel=localMode?'Local fork':testnetMode?'Elysium Testnet':'Elysium Mainnet';
  const notice=deployment.error?errorText(deployment.error):!address?'Connect an injected wallet to view your vault.':'';
  const status=<>
    {wrongNetwork && <div className="notice warn">Your wallet is on a different network. <button className="button secondary" onClick={()=>switchChain.mutate({chainId})}>Switch network</button></div>}
    {!betaMode && (network.isError || network.data?.stale) && <div className="notice warn">Transactions are paused until the network can be verified. <button className="text-button" onClick={()=>void network.refetch()}>Retry</button></div>}
    {connect.isPending && <p role="status" className="notice">Waiting for wallet connection…</p>}
    {connect.error && <div role="alert" className="notice warn">{walletRequestRejected(connect.error)
      ? 'Wallet connection was declined.' : 'Could not connect. Open or unlock your browser wallet and try again.'}</div>}
    {wrongNetwork && switchChain.error && <div role="alert" className="notice warn">{walletRequestRejected(switchChain.error)
      ? 'Network switch was declined.' : `Could not switch networks. Select ${networkLabel} in your wallet and try again.`}</div>}
    {vault.error && <div role="alert" className="notice warn">{errorText(vault.error)}</div>}
  </>;
  const releaseNotice=testnetMode && <div className="notice" aria-label="Testnet release status"><strong>Testnet · Test assets only.</strong> {testnetDeployment?'Use a dedicated test wallet.':'Vault deployment is awaiting approval.'}</div>;
  if (route==='landing') return <Landing name={brand} repo={repo} readOnly={betaMode} status={<>{releaseNotice}{status}</>}/>;

  const history=records.data ?? [];
  const activity=<section className="section-block">
    <div className="section-heading"><h2>Confirmed transactions</h2>{vault.data&&<span className="asset-inline">{assetLogo()}{asset.symbol}</span>}</div>
    {records.isError?<Empty title="History unavailable" error><button className="text-button" onClick={()=>void records.refetch()}>Retry history</button></Empty>:
      records.isFetching&&!records.data?<Skeleton label="Loading confirmed activity…"/>:
      history.length?<div className="table-frame" tabIndex={0} role="region" aria-label="Confirmed vault events"><table>
        <thead><tr><th scope="col">Event</th><th scope="col">Amount</th><th scope="col">Transaction</th></tr></thead>
        <tbody>{[...history].reverse().map(row=><tr key={row.hash+String(row.index)}>
          <th scope="row">{row.executor?(row.executor===zeroAddress?'Executor revoked':'Executor authorized'):row.event}</th>
          <td className="value">{row.amount!==undefined?<span className="asset-inline">{assetLogo()}<Value>{showAmount(row.amount)}</Value></span>:'Unavailable'}</td>
          <td><code title={row.hash}>{short(row.hash)}</code></td>
        </tr>)}</tbody></table></div>:<Empty title="No confirmed activity">{vault.data?'No transactions were found in the current block window.':'Activity appears once a vault is available.'}</Empty>}
  </section>;

  const chart=<section className="section-block chart" aria-label="Net deposit history"><div className="section-heading"><div>
    <h2>Net deposits</h2><p>Confirmed deposits and withdrawals in the latest 2,000 blocks.</p></div></div>
    {records.isError?<Empty title="Deposit history unavailable" error><button className="text-button" onClick={()=>void records.refetch()}>Retry</button></Empty>:
      records.isFetching&&!records.data?<Skeleton label="Loading deposit history…"/>:
      history.length?<ResponsiveContainer width="100%" height={240}><AreaChart data={history} margin={{top:16,right:16,bottom:8,left:0}}>
        <XAxis dataKey="block" tick={{fill:'var(--muted)',fontSize:12}} minTickGap={35}/><YAxis tick={{fill:'var(--muted)',fontSize:12}}/>
        <Tooltip contentStyle={{background:'var(--surface)',border:'1px solid var(--border)'}}/>
        <Area name={'Net flow · '+asset.symbol} type="linear" dataKey="value" stroke="var(--text)" fill="var(--secondary-surface)" isAnimationActive={false}/>
      </AreaChart></ResponsiveContainer>:<Empty title="No deposit activity to chart"/>}
  </section>;

  const publicVaults:Record<string,{title:string;description:string}>={
    create:{title:'Vault creation is unavailable on Mainnet',description:'There is no production vault factory available through this application.'},
    fund:{title:'Deposits and withdrawals are unavailable on Mainnet',description:'There is no production vault deployment to fund or withdraw from.'},
    emergency:{title:'No production vault to recover',description:'Emergency recovery is available only when the owner has a verified vault on a supported deployment.'},
    analytics:{title:'Vault performance is unavailable',description:'There are no production positions or realized returns to report.'},
    history:{title:'Vault activity is unavailable',description:'There are no production vault events for this application to display.'},
  };
  const idleVaultPanel=<IdleVaultV2 key={address} address={address} rpc={rpc} wallet={wallet.data}
    correctNetwork={!wrongNetwork} connect={()=>setConnectOpen(true)}/>;
  const nativeMarketPanel=<Evle key={route+address} route={route} address={address} rpc={rpc} wallet={wallet.data}
    correctNetwork={!wrongNetwork} connect={()=>setConnectOpen(true)} catalog={['earn','borrow','markets'].includes(route)}/>;
  const marketCatalog=<MarketCatalog key={route} route={route} native={nativeMarketPanel}/>;
  let body:ReactNode;
  if (route==='earn') {
    body=<div className="earn-content">
      <VaultProducts showLink/>
      {nativePrimary?marketCatalog:testnetMode?<Empty title="Market research is available on Mainnet"/>:
        <Suspense fallback={<Skeleton label="Loading market evidence…"/>}><YieldDiscovery embedded hideKinlend={!showLegacy}/></Suspense>}
    </div>;
  } else if (route==='explore' && betaMode) {
    body=<div className="public-overview"><VaultProducts/><section className="overview-note">
      <h2>How a personal vault works</h2><p>Each asset has its own vault. The owner controls withdrawals and can revoke delegated execution.</p>
      <p>{idleRelease?'The Idle Vault V2 contracts have not received an independent security audit.':
        'Mainnet vaults have yet to be deployed. The contracts have not received an independent security audit.'}</p>
      <a className="text-button" href="/docs/personal-vaults">Docs</a>
    </section></div>;
  } else if (route==='portfolio' && betaMode) {
    body=<Suspense fallback={<Skeleton label="Loading portfolio…"/>}>
      {showLegacy?<FinancialPortfolio key={address} address={address} rpc={rpc} wallet={wallet.data} local={false}
        correctNetwork={!wrongNetwork} onConnect={()=>setConnectOpen(true)}/>:
        <a className="text-button native-legacy-link" href="/portfolio?lending=legacy">Legacy positions</a>}
      {nativePrimary&&legacyLending&&<a className="text-button" href="/portfolio">Back to Erolend positions</a>}
      {idleRelease?idleVaultPanel:<p className="notice">Erolend personal vaults are unavailable on Mainnet.</p>}
    </Suspense>;
  } else if (betaMode&&(devIdleRelease||devEvleRelease)&&route==='create') {
    body=<Suspense fallback={<Skeleton label="Loading unsigned deployment…"/>}>
      <IdleV2Admin product={devEvleRelease?'evle':'idle-v2'} address={address} rpc={rpc} wallet={wallet.data} connect={()=>setConnectOpen(true)}/>
    </Suspense>;
  } else if (betaMode&&idleRelease&&['create','fund','emergency','history'].includes(route)) {
    body=<Suspense fallback={<Skeleton label="Loading vault…"/>}>{idleVaultPanel}</Suspense>;
  } else if (betaMode && publicVaults[route]) {
    const message=publicVaults[route];
    body=<div className="availability"><Empty title={message.title}>
      <p>{message.description}</p><a className="text-button" href="/explore">Explore vaults</a>
    </Empty></div>;
  } else if (route==='analytics') {
    body=<>{notice&&<div className="notice">{notice}</div>}<div className="overview-head"><h2>Vault balances</h2>{assetPicker()}</div>
      {vault.data?<div className="metrics">
        <Metric label="Portfolio value" value={showAmount(vault.data.position[0]?vault.data.available+vault.data.position[1]:undefined)}/>
        <Metric label="Total deposits" value={showAmount(vault.data.deposited)}/>
        <Metric label="Available to withdraw" value={showAmount(vault.data.available)}/>
        <Metric label="Realized PnL" value={showAmount(vault.data.realized)}/>
        <Metric label="Idle balance" value={showAmount(vault.data.idle)}/>
        <Metric label="Strategy allocation" value={showAmount(vault.data.position[0]?vault.data.position[1]:undefined)}/>
        <Metric label="Unrealized PnL" value={showAmount(vault.data.position[0]?vault.data.position[2]:undefined)}/>
      </div>:<Empty title="No vault balance available"><a className="text-button" href="/portfolio">View personal vaults</a></Empty>}
      {route==='analytics'&&<>{chart}<section className="section-block chart">
        <h2>Realized strategy performance</h2><p>Realized proceeds minus cost and assessed fees in the latest 2,000 blocks.</p>
        {performance.isError?<Empty title="Strategy history unavailable" error><button className="text-button" onClick={()=>void performance.refetch()}>Retry</button></Empty>:
          performance.isFetching&&!performance.data&&vault.data?<Skeleton label="Loading strategy events…"/>:
          performance.data?.length?<ResponsiveContainer width="100%" height={240}><AreaChart data={performance.data}>
            <XAxis dataKey="block"/><YAxis/><Tooltip contentStyle={{background:'var(--surface)',border:'1px solid var(--border)'}}/>
            <Area dataKey="pnl" name={'Realized '+asset.symbol} stroke="var(--text)" fill="var(--secondary-surface)" isAnimationActive={false}/>
          </AreaChart></ResponsiveContainer>:<Empty title="No realized strategy events"/>}
      </section></>}
    </>;
  } else if (route==='explore' || route==='portfolio') {
    body=<>{route==='explore'&&<VaultProducts/>}<section className="section-block"><div className="overview-head">{assetPicker()}<a className="button secondary" href="/create">Create vault</a></div>
      {notice&&<p className="notice">{notice}</p>}
      <div className="vault-row">{assetLogo()}<div><strong>{asset.symbol} personal vault</strong>
        <p className={vault.data?'mono':undefined}>{vault.data?.address ?? 'No verified vault address found for the selected asset.'}</p></div>
        {vault.data&&<a className="button secondary" href="/fund">Deposit or withdraw</a>}</div>
      <div className="action-strip"><a className="text-button" href="/activity">Transaction history</a><a className="text-button" href="/emergency">Emergency withdrawal</a></div>
      {vault.data&&<a className="text-button" href="/analytics">View vault balances and analytics</a>}
    </section>{route==='portfolio'&&localMode&&<Suspense fallback={<Skeleton label="Loading direct market positions…"/>}>
      <FinancialPortfolio key={address} address={address} rpc={rpc} wallet={wallet.data} local correctNetwork={!wrongNetwork} onConnect={()=>setConnectOpen(true)}/>
    </Suspense>}</>;
  } else if (route==='create') {
    body=<section className="form-panel"><p>Choose an asset. The connected wallet will be the immutable owner.</p>
      {notice&&<p className="notice">{notice}</p>}{assetPicker()}
      {vault.data?<a className="button secondary" href="/fund">Manage existing vault</a>:
        <button className="button primary" disabled={!ready||pending||vault.isFetching} onClick={()=>setConfirm('create')}>Review vault creation</button>}
    </section>;
  } else if (route==='fund') {
    body=<section className="form-panel">
      <p className={vault.data?'mono':undefined}>{vault.data?.address || notice || 'Select an asset with an existing vault.'}</p>{assetPicker()}
      <form onSubmit={previewFunding}>
        <label className="field">Operation<select aria-label="Operation" value={action} onChange={event=>{
          const next=event.target.value;
          if (next==='deposit'||next==='withdraw'||next==='all') setAction(next);
        }}><option value="deposit">Deposit</option><option value="withdraw">Withdraw</option><option value="all">Withdraw all</option></select></label>
        {action!=='all'&&<label className="field">Amount<input inputMode="decimal" value={amount} onChange={event=>setAmount(event.target.value)}/></label>}
        {asset.symbol==='WHYPE'&&<label className="check"><input type="checkbox" checked={native} onChange={event=>setNative(event.target.checked)}/>{assetLogo(true)} Use native HYPE</label>}
        <p className="form-balance">Available to withdraw {showAmount(vault.data?.available)}</p>
        {testnetMode&&registryPause.data===true&&<p role="status">Deposits are paused. The owner can still withdraw idle test assets.</p>}
        <button className="button primary" disabled={!ready||!vault.data||pending||(action==='deposit'&&depositBlocked)}>Review transaction</button>
      </form><a className="text-button" href="/activity">Transaction history</a>
    </section>;
  } else if (route==='borrow') {
    body=nativePrimary?<>{marketCatalog}<a className="text-button native-legacy-link" href="/portfolio?lending=legacy">Legacy positions</a></>:
      testnetMode?<Empty title="Borrow market research is available on Mainnet"/>:
      <Suspense fallback={<Skeleton label="Loading borrowing markets…"/>}><Borrow/></Suspense>;
  } else if ((route==='markets'||route==='strategies')&&testnetMode) {
    body=<Empty title="Strategies are unavailable on Testnet">Verified deposits remain idle.</Empty>;
  } else if (route==='markets') {
    body=nativePrimary?<>{marketCatalog}<a className="text-button native-legacy-link" href="/portfolio?lending=legacy">Legacy positions</a></>:
      <Suspense fallback={<Skeleton label="Loading market evidence…"/>}><YieldDiscovery/></Suspense>;
  } else if (route==='strategies') {
    body=<div className="public-overview"><section className="overview-note"><h2>Vault strategy eligibility</h2>
      <p>Mainnet allocation is closed. A strategy needs qualified independent pricing, measurable withdrawal liquidity, and deployment-specific security review.</p>
      <a className="text-button" href="/security">Read the risk disclosures</a></section>
      <section className="strategy-candidate"><div className="section-heading"><div><h2>USDC lending</h2>
        <p>Research for the planned USDC Vault.</p></div><span className="planned-status">Under review</span></div>
        <div className="asset-inline"><ProtocolIcon venue="Kinlend" chainId={mainnet.chainId}/><strong>Kinlend</strong></div>
        <p>Kinlend is an external lending venue. Any future allocation would depend on qualifying the specific market and its owner withdrawal path. External liquidity and indicative APR belong to that market.</p>
        <a className="text-button" href="/markets">View market-level eligibility</a>
      </section></div>;
  } else if (route==='history') {
    body=<>{assetPicker()}{activity}</>;
  } else if (route==='security') {
    body=<section className="prose">
      <h2>Custody</h2><p>The vault owner is the only party authorized to withdraw. The guardian can pause deposits and new allocations. The factory has no custody of vault balances.</p>
      <h2>Strategy review</h2><p>The current application has not received an independent security audit. Allocation stays disabled until pricing, withdrawal liquidity, and adapter security are independently reviewed.</p>
      <p>Token-level controls, external protocol failures, and illiquidity may still affect withdrawals.</p>
      <div className="action-strip"><a className="text-button" href="/strategies">Review strategy eligibility</a>
        {!betaMode&&<a className="text-button" href="/emergency">Emergency withdrawal</a>}</div>
    </section>;
  } else if (docsRoute) {
    body=<Suspense fallback={<Skeleton label="Loading Docs…"/>}><ProductDocs slug={route==='docs'?'introduction':route.slice(5)}/></Suspense>;
  } else if (route==='emergency') {
    body=<section className="form-panel">
      <p>Idle funds can be withdrawn while deposits are paused. Closing an active position depends on protocol liquidity.</p>{assetPicker()}
      <p className="form-balance">Available idle {showAmount(vault.data?.available)}</p>
      <a className="button secondary" href="/fund" onClick={()=>setAction('withdraw')}>Withdraw available assets</a>
      {vault.data?.activeAdapter && vault.data.activeAdapter!==zeroAddress&&<>
        <label className="field">Minimum strategy proceeds ({asset.symbol})<input inputMode="decimal" value={emergencyMinimum} onChange={event=>setEmergencyMinimum(event.target.value)}/></label>
        <p>An emergency exit can realize a loss. A minimum of zero accepts any proceeds. A successful local exit revokes the executor and approved adapter.</p>
        <button className="button secondary" disabled={!ready||pending||!emergencyMinimum.trim()} onClick={()=>setConfirm('emergency')}>Review strategy exit</button>
      </>}
    </section>;
  } else if (route==='settings') {
    body=<section className="form-panel">
      <h2>{networkLabel}</h2>
      {!betaMode&&<section className="section-block"><h2>Vault executor</h2>{assetPicker()}
        <p>Current executor {vault.data?(vault.data.executor===zeroAddress?'Disabled':vault.data.executor):'Unavailable'}</p>
        <p>Only the owner can withdraw, exit, or claim rewards. Changing the executor clears any local allocation grant.</p>
        <label className="field">Executor address<input value={executorInput} onChange={event=>setExecutorInput(event.target.value)} placeholder="0x…"/></label>
        <div className="actions">
          <button className="button secondary" disabled={!ready||!vault.data||!isAddress(executorInput.trim())||executorInput.trim()===zeroAddress||pending} onClick={()=>setConfirm('authorize')}>Review executor authorization</button>
          <button className="button secondary" disabled={!ready||!vault.data||vault.data.executor===zeroAddress||pending} onClick={()=>setConfirm('revoke')}>Revoke executor</button>
        </div>
      </section>}
    </section>;
  } else {
    body=<Empty title="This route is unavailable"><a className="text-button" href="/earn">Go to Earn</a></Empty>;
  }

  const preview = confirm==='create' ? 'Create a '+asset.symbol+' vault owned by '+address :
    confirm==='authorize' ? 'Authorize '+executorInput.trim()+' for vault '+vault.data?.address :
    confirm==='emergency' ? 'Exit the strategy with minimum proceeds of '+emergencyMinimum+' '+asset.symbol :
    confirm==='revoke' ? 'Revoke executor permissions for '+vault.data?.address :
    (action==='all'?'Withdraw all available '+(native?'HYPE':asset.symbol):(action==='deposit'?'Deposit ':'Withdraw ')+amount+' '+(native?'HYPE':asset.symbol))+
    (action==='deposit'&&!native?'. Your wallet may also request an exact-token allowance.':'.');

  return <Workspace brand={brand} route={route} menu={menu} setMenu={setMenu} wallet={walletActions} readOnly={betaMode}>
    {!docsRoute&&<div className={'page-heading'+(route==='earn'||route==='borrow'?' earn-heading':'')}>
      <h1>{pageTitle(route)}</h1>{route==='earn'&&<p>{nativePrimary?'View native USDC lending and manage your personal vaults.':'Explore personal vaults and review lending markets on Elysium.'}</p>}
      {route==='borrow'&&<p>{nativePrimary?'View the native USDC market and WHYPE collateral requirements.':'Compare observed borrowing liquidity, collateral requirements, and historical rates.'}</p>}
    </div>}
    {releaseNotice}{status}
    {nativePrimary&&['portfolio','history'].includes(route)&&!(route==='portfolio'&&legacyLending)&&nativeMarketPanel}
    {!betaMode&&!confirm&&!connectOpen&&transaction&&<section role="status" className={'notice tx-state'+(pending?' is-pending':'')}><Value>{transaction}</Value>
      {hash&&<code>{hash}</code>}{uncertain&&<button className="text-button" onClick={()=>void checkReceipt()}>Check transaction status</button>}
    </section>}
    {body}
    {connectOpen&&<Dialog title="Connect wallet" kind="transaction-dialog wallet-dialog" onClose={()=>setConnectOpen(false)}>
      <p>{betaMode?'Connect to view your balances and positions on Elysium Mainnet.':'Use an injected wallet for '+networkLabel+'. Review connection requests in your wallet.'}</p>
      <div className="actions">
        <button className="button secondary" onClick={()=>setConnectOpen(false)}>Cancel</button>
        {walletOptions.map(connector=><button key={connector.uid} className="button primary" onClick={()=>{setConnectOpen(false);connect.mutate({connector});}}>
          {walletOptions.length===1?'Continue with wallet':`Connect ${connector.name}`}
        </button>)}
      </div>
      {walletOptions.length===0&&<p>No injected wallet was detected.</p>}
    </Dialog>}
    {!betaMode&&confirm&&<Dialog title="Transaction preview" kind="transaction-dialog" onClose={()=>setConfirm(null)}>
      <div className="transaction-summary">{assetLogo(confirm==='fund'&&native)}<p>{preview}</p></div>
      <p className="transaction-chain">Chain {chainId} · {testnetMode?'Test HYPE gas only':'Local development gas only'}</p>
      <div className="actions"><button className="button secondary" onClick={()=>setConfirm(null)}>Cancel</button>
        <button className="button primary" disabled={!ready||pending} onClick={()=>void execute()}>Simulate and sign</button></div>
    </Dialog>}
  </Workspace>;
}
