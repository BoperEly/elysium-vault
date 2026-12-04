import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { erc20Abi, formatUnits, isAddressEqual, maxUint128, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { mainnet } from '@elysium/config';
import { kinlend, kinlendActions, kinlendMarkets, kinlendUsesFullPosition, parseAmount, prepareKinlend, readKinlendPosition, type KinlendAction } from '@elysium/sdk';
import { Dialog, Empty, Skeleton } from './Ui';
import { TokenIcon } from './AssetIcons';

type Props = { address?:Address; rpc?:PublicClient; wallet?:WalletClient; local:boolean; correctNetwork:boolean; onConnect:()=>void };
const errorMessage=(error:unknown)=>error instanceof Error?error.message:'Request failed.';
const display=(value:bigint|null|undefined,decimals:number,symbol:string)=>value==null?'Unavailable':`${formatUnits(value,decimals)} ${symbol}`;
const exactMin = (...values: bigint[]) => values.reduce((a,b)=>a<b?a:b);
const releaseRequirements:Record<KinlendAction,string> = {
  supply:'Supply requires verified exit liquidity at the intended size and a reviewed approval flow.',
  redeemPartial:'Withdrawal requires verified executable liquidity and a reviewed withdrawal flow.',
  redeem:'Full withdrawal requires enough executable liquidity for the position and a reviewed withdrawal flow.',
  collateral:'Adding collateral requires a reviewed token approval and settlement flow.',
  borrow:'Borrowing requires qualified independent pricing, verified liquidity, and a reviewed execution flow.',
  repay:'Repayment requires a reviewed debt quote and approval flow.',
  repayAll:'Full repayment requires a reviewed debt-share quote and allowance handling as interest accrues.',
  withdraw:'Collateral withdrawal requires a reviewed execution flow. Positions with debt also require qualified independent pricing.',
};

export function FinancialPortfolio({address,rpc,wallet,local,correctNetwork,onConnect}:Props) {
  const chain=local?31337:99901;
  const [marketId,setMarketId]=useState(kinlend.id);
  const market=kinlendMarkets.find(candidate=>candidate.id===marketId)??kinlend;
  const walletBalances=useQuery({queryKey:['wallet-balances',chain,address],enabled:Boolean(rpc&&address&&correctNetwork),refetchInterval:30_000,
    queryFn:async()=>{
      if (!rpc||!address) throw Error('Wallet unavailable.');
      const [verifiedChain,block] = await Promise.all([rpc.getChainId(),rpc.getBlock()]);
      if (verifiedChain!==chain||block.number===null||(!local&&Math.abs(Date.now()/1000-Number(block.timestamp))>120)) throw Error('Wallet balance network verification failed.');
      const at={blockNumber:block.number};
      return Promise.allSettled([rpc.getBalance({address,...at}),...mainnet.assets.map(async token=>{
        const [code,decimals]=await Promise.all([rpc.getCode({address:token.address,...at}),
          rpc.readContract({address:token.address,abi:erc20Abi,functionName:'decimals',...at})]);
        if(!code||decimals!==token.decimals) throw Error('Token could not be verified.');
        return rpc.readContract({address:token.address,abi:erc20Abi,functionName:'balanceOf',args:[address],...at});
      })]);
    }});
  const position=useQuery({queryKey:['kinlend-position',chain,address,market.id],enabled:Boolean(rpc&&address&&correctNetwork),refetchInterval:30_000,
    queryFn:()=>readKinlendPosition(rpc!,address!,chain,market.id)});
  const [action,setAction]=useState<KinlendAction>('supply');
  const [amount,setAmount]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [pending,setPending]=useState<{hash:Hex; label:string}>();
  const [localReceipts,setLocalReceipts]=useState<{hash:Hex; label:string; status:string}[]>([]);
  const [preview,setPreview]=useState<Awaited<ReturnType<typeof prepareKinlend>>>();
  const working=useRef(false);
  const decimals=action==='collateral'||action==='withdraw'?18:6;
  const symbol=decimals===18?'WHYPE':'USDC';
  const amountInUnits=()=>kinlendUsesFullPosition(action)?0n:parseAmount(amount,decimals);

  async function review(event:FormEvent) {
    event.preventDefault();
    if (!import.meta.env.DEV||!local||!address||!rpc||!correctNetwork||working.current||pending) return;
    working.current=true;
    setBusy(true);
    setMessage('');
    try { setPreview(await prepareKinlend(rpc,address,chain,action,amountInUnits(),market.id)); }
    catch(error) { setMessage(errorMessage(error)); }
    finally {working.current=false;setBusy(false);}
  }

  async function checkReceipt({hash,label}:{hash:Hex; label:string}) {
    if (!rpc) return;
    try {
      const receipt=await rpc.waitForTransactionReceipt({hash,timeout:30_000});
      if (receipt.transactionHash!==hash) throw Error('The transaction was replaced.');
      setPending(undefined);
      setLocalReceipts(previous=>[{hash,label,status:receipt.status},...previous.filter(item=>item.hash!==hash)]);
      setMessage(receipt.status==='success'?`Confirmed on the local fork. ${hash}`:`Reverted on the local fork. ${hash}`);
      await Promise.all([walletBalances.refetch(),position.refetch()]);
    } catch {
      setMessage(`Original receipt unavailable. Check your wallet before retrying. ${hash}`);
    }
  }

  async function signLocal() {
    if (!import.meta.env.DEV||!local||!address||!rpc||!wallet||!preview||working.current||pending) return;
    working.current=true;
    setBusy(true);
    try {
      if (await wallet.getChainId()!==31337 || await rpc.getChainId()!==31337 ||
        !/^anvil\//i.test(await rpc.request({method:'web3_clientVersion'})) ||
        !(await wallet.getAddresses()).some(account=>isAddressEqual(account,address))) throw Error('Switch to the connected account on loopback Anvil.');
      const next=await prepareKinlend(rpc,address,31337,action,amountInUnits(),market.id);
      if (next.to!==preview.to||next.data!==preview.data||next.gas>preview.gas||next.settlementAmount!==preview.settlementAmount) {
        throw Error('The transaction changed. Review a fresh preview.');
      }
      const hash=await wallet.sendTransaction({account:address,to:next.to,data:next.data,value:next.value,gas:next.gas,chain:wallet.chain??null});
      const sent={hash,label:next.label};
      setPending(sent);
      setPreview(undefined);
      setMessage(`Awaiting the local receipt for ${hash}.`);
      await checkReceipt(sent);
    } catch(error) { setMessage(errorMessage(error)); }
    finally {setPreview(undefined);working.current=false;setBusy(false);}
  }

  if (!address) return <Empty title="Connect a wallet to view your portfolio"><button type="button" className="text-button" onClick={onConnect}>Connect wallet</button></Empty>;
  if (!correctNetwork) return <Empty title="Switch networks to view the portfolio"/>;
  const snapshot=position.isError?undefined:position.data;
  const walletAmount = (token: string) => {
    if (walletBalances.isError) return null;
    const result=walletBalances.data?.[mainnet.assets.findIndex(item=>item.symbol===token)+1];
    return result?.status==='fulfilled'?result.value:null;
  };
  let maximum:bigint|null=null;
  if (snapshot && local && market.id===kinlend.id) {
    const held=walletAmount(symbol);
    if (action==='supply' && held!==null) maximum=exactMin(held,maxUint128);
    if (action==='collateral' && held!==null) maximum=exactMin(held,maxUint128-snapshot.collateral);
    if (action==='repay' && held!==null) maximum=exactMin(held,snapshot.debt>0n?snapshot.debt-1n:0n);
    if (action==='redeemPartial') maximum=exactMin(snapshot.supplyValue,snapshot.availableLiquidity);
    if (action==='borrow') maximum=snapshot.borrowCapacity;
    if (action==='withdraw') maximum=snapshot.withdrawableCollateral;
  }
  return <>
    <section className="section-block">
      <h2>Wallet balances</h2><p className="mono" style={{overflowWrap:'anywhere'}}>{address}</p>
      {walletBalances.isPending?<Skeleton label="Reading wallet balances…"/>:<div className="table-frame"><table aria-label="Wallet balances"><thead><tr><th scope="col">Asset</th><th scope="col">Balance</th></tr></thead>
        <tbody>{[{symbol:'HYPE',decimals:18,address:null},...mainnet.assets].map((token,index)=>{
          const result=walletBalances.isError?undefined:walletBalances.data?.[index];
          return <tr key={token.symbol}><th scope="row"><span className="asset-inline"><TokenIcon chainId={99901} address={token.address}/>{token.symbol}</span></th>
            <td>{display(result?.status==='fulfilled'?result.value:undefined,token.decimals,token.symbol)}</td></tr>;
        })}</tbody></table></div>}
      {walletBalances.isError&&<button type="button" className="text-button" onClick={()=>void walletBalances.refetch()}>Retry balances</button>}
    </section>
    <section className="section-block">
      <h2>{market.symbol} / USDC position</h2>
      {!local&&<label className="field">Lending market <select value={market.id} disabled={busy} onChange={event=>{
        setMarketId(event.target.value as Hex);
        setMessage('');
        setPreview(undefined);
      }}>
        {kinlendMarkets.map(item=><option key={item.id} value={item.id}>{item.symbol} / USDC</option>)}
      </select></label>}
      {position.isPending?<Skeleton label="Reading position…"/>:snapshot?<>
        <dl className="detail-grid">
          <dt>Supplied</dt><dd>{display(snapshot.supplyValue,6,'USDC')}</dd>
          <dt>Collateral</dt><dd>{display(snapshot.collateral,snapshot.collateralDecimals,market.symbol)}</dd>
          <dt>Collateral value at the protocol price</dt><dd>{display(snapshot.collateralValue,6,'USDC')}</dd>
          <dt>Outstanding debt</dt><dd>{display(snapshot.debt,6,'USDC')}</dd>
          <dt>Debt interest since last protocol update</dt><dd>{display(snapshot.debtAccrued,6,'USDC')}</dd>
          <dt>Supply interest since last protocol update</dt><dd>{display(snapshot.supplyAccrued,6,'USDC')}</dd>
          <dt>Market liquidity</dt><dd>{display(snapshot.availableLiquidity,6,'USDC')}</dd>
          <dt>LTV at the protocol price</dt><dd>{snapshot.ltvBps===null?'Unavailable':`${formatUnits(snapshot.ltvBps,2)}%`}</dd>
          <dt>Market liquidation threshold</dt><dd>{formatUnits(market.params.lltv,16)}%</dd>
          <dt>Debt limit at that threshold</dt><dd>{display(snapshot.liquidationDebt,6,'USDC')}</dd>
          <dt>Protocol liquidation condition</dt><dd>{snapshot.debt===0n?'No debt':snapshot.liquidationEligible===null?'Unavailable':snapshot.liquidationEligible?'Threshold exceeded':'Threshold within limit'}</dd>
        </dl>
        <p>Kinlend’s market oracle determines that protocol estimate. Independent pricing is unqualified. Observed at {new Date(Number(snapshot.observedAt)*1000).toLocaleString()}.</p>
      </>:<Empty title="Position unavailable" error><button type="button" className="text-button" onClick={()=>void position.refetch()}>Retry position</button></Empty>}
      {local?<p className="notice">Transactions use disposable local fork assets.</p>:
        <p>{market.id===kinlend.id?releaseRequirements[action]:'This market has been verified for position reads. Its transaction path is awaiting review.'}</p>}
      {import.meta.env.DEV&&local&&snapshot&&market.id===kinlend.id&&<form onSubmit={review} className="actions">
        <label className="field">Operation<select value={action} disabled={busy||Boolean(pending)} onChange={event=>{setAction(event.target.value as KinlendAction);setAmount('');setMessage('');}}>
          {Object.entries(kinlendActions).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></label>
        {!kinlendUsesFullPosition(action)&&<label className="field">Amount <input inputMode="decimal" value={amount} disabled={busy||Boolean(pending)} onChange={event=>setAmount(event.target.value)}/></label>}
        {maximum!==null&&maximum>0n&&<button type="button" className="text-button" disabled={busy||Boolean(pending)}
          onClick={()=>setAmount(formatUnits(maximum,decimals))}>Max</button>}
        <button type="submit" className="button secondary" disabled={busy||Boolean(pending)}>Simulate unsigned operation</button>
      </form>}
      {message&&<p role="status" className="notice" style={{overflowWrap:'anywhere'}}>{message}</p>}
      {import.meta.env.DEV&&pending&&!busy&&<button type="button" className="text-button" onClick={()=>{
        setBusy(true);
        void checkReceipt(pending).finally(()=>setBusy(false));
      }}>Check local receipt</button>}
      {local&&localReceipts.length>0&&<><h3>Local transaction history</h3>
        <ul>{localReceipts.map(item=><li key={item.hash} style={{overflowWrap:'anywhere'}}>
          {item.label} · {item.status==='success'?'Confirmed':'Reverted'} · <code>{item.hash}</code>
        </li>)}</ul></>}
    </section>
    {preview&&<Dialog title="Kinlend operation" onClose={()=>{if(!busy)setPreview(undefined);}}>
      <p>{preview.label}. Estimated gas {preview.gas.toLocaleString()}.</p>
      {preview.approval!==undefined&&<p>Allowance {display(preview.approval,action==='collateral'?18:6,action==='collateral'?'WHYPE':'USDC')} to {kinlend.core}</p>}
      {preview.approval===undefined&&<p>Quoted amount {display(preview.settlementAmount,decimals,symbol)}</p>}
      {action==='repayAll'&&<p>The amount can change as interest accrues. Review a fresh quote if the allowance needs to change.</p>}
      <p className="mono" style={{overflowWrap:'anywhere'}}>Target {preview.to}</p>
      <p>Owner and settlement account {address}</p>
      {import.meta.env.DEV&&local&&<button type="button" className="button primary" disabled={busy} onClick={()=>void signLocal()}>Sign on local fork</button>}
    </Dialog>}
  </>;
}
