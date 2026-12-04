import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatUnits, getAddress, isAddress, isAddressEqual, zeroAddress, type Address, type Hex,
  type PublicClient, type WalletClient } from 'viem';
import { parseAmount } from '@elysium/sdk';
import { evleAbi, evleLabels, hasApprovedEvleRisk, prepareEvle, readEvle, type EvleAction, type EvleRelease } from '../../../packages/sdk/src/evle';
import { checkIdleWallet } from './idleV2';
import { Dialog } from './Ui';

function configured(raw:string|undefined):EvleRelease|undefined {
  if (!raw) return undefined;
  const {address,runtimeHash,blockNumber,primaryRiskHash}=JSON.parse(raw);
  if (!isAddress(address)||address===zeroAddress||!/^0x[0-9a-f]{64}$/.test(runtimeHash)||!/^\d+$/.test(blockNumber)||
    BigInt(blockNumber)<=0n||(primaryRiskHash!==undefined&&!/^0x[0-9a-f]{64}$/.test(primaryRiskHash))) {
    throw Error('Invalid EVLE deployment record.');
  }
  return {address:getAddress(address),runtimeHash,blockNumber:BigInt(blockNumber),primaryRiskHash};
}
export const evleRelease=configured(import.meta.env.VITE_EVLE_DEPLOYMENT);
export const devEvleRelease=import.meta.env.DEV&&import.meta.env.VITE_EVLE_ADMIN==='1'&&window.location.hostname==='127.0.0.1';
type Props={route:string;address?:Address;rpc?:PublicClient;wallet?:WalletClient;correctNetwork:boolean;connect:()=>void};
type Quote=Awaited<ReturnType<typeof prepareEvle>>;
type Pending={hash:Hex;quote:Quote};
const pendingByAccount=new Map<Address,Pending>();
const signingAccounts=new Set<Address>();
const viewAddress='0x0000000000000000000000000000000000000001';
const decimals=(action:EvleAction)=>action==='withdraw'||action==='addCollateral'||action==='removeCollateral'?18:6;
const usdc=(amount:bigint)=>formatUnits(amount,6)+' USDC';

export function Evle({route,address,rpc,wallet,correctNetwork,connect}:Props) {
  const release=evleRelease;
  const [operation,setOperation]=useState<EvleAction>(route==='borrow'?'borrow':'supply');
  const [amount,setAmount]=useState('');
  const [quote,setQuote]=useState<Quote>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [pending,setPending]=useState(()=>address?pendingByAccount.get(address):undefined);
  const working=useRef(false);
  const market=useQuery({queryKey:['evle',address,release?.address],enabled:Boolean(release&&rpc&&(!address||correctNetwork)),
    queryFn:()=>readEvle(rpc!,release!,address??viewAddress),refetchInterval:15_000});
  const state=market.isError?undefined:market.data;
  const approvedSource=Boolean(release&&state&&hasApprovedEvleRisk(release,state.riskHash));
  const approvedRisk=Boolean(approvedSource&&state?.risk);
  const activity=useQuery({queryKey:['evle-activity',address,release?.address],enabled:Boolean(address&&release&&rpc&&route==='history'&&state),
    queryFn:async()=>{
      const toBlock=state!.blockNumber-1n;
      const fromBlock=toBlock-1999n>release!.blockNumber?toBlock-1999n:release!.blockNumber;
      if (fromBlock>toBlock) return [];
      return (await rpc!.getLogs({address:release!.address,events:evleAbi.filter(item=>item.type==='event'),fromBlock,toBlock,strict:true}))
        .filter(log=>isAddressEqual(log.args.account,address!)).reverse();
    }});
  const actions=state?[
    ...(state.supplyOpen&&approvedSource?['supply' as const]:[]),
    ...(state.supplyShares>0n&&state.cash>0n?['withdraw' as const]:[]),
    ...(state.borrowingOpen&&approvedRisk&&state.risk![1]>=1_000_000n?['borrow' as const]:[]),
    ...(state.owed>0n?['repay' as const]:[]),
    ...(state.owed>0n||approvedRisk?['addCollateral' as const]:[]),
    ...(state.collateral>0n&&(state.owed===0n||approvedRisk)?['removeCollateral' as const]:[]),
  ]:[];
  const selected=actions.includes(operation)?operation:actions[0];

  async function run(work:()=>Promise<void>) {
    if (working.current) return;
    working.current=true;
    setBusy(true);
    setMessage('');
    try {await work();}
    catch(error) {setMessage(error instanceof Error?error.message:'EVLE operation failed.');}
    finally {working.current=false;setBusy(false);}
  }
  async function confirm(sent:Pending) {
    const receipt=await rpc!.waitForTransactionReceipt({hash:sent.hash,confirmations:2,timeout:30_000});
    const [tx,block]=await Promise.all([rpc!.getTransaction({hash:sent.hash}),rpc!.getBlock({blockNumber:receipt.blockNumber})]);
    if (receipt.transactionHash!==sent.hash||receipt.blockHash!==block.hash||tx.blockHash!==block.hash||
      !tx.to||!isAddressEqual(tx.to,sent.quote.to)||!isAddressEqual(tx.from,sent.quote.account)||
      tx.input!==sent.quote.data||tx.value!==sent.quote.value) throw Error('Original receipt could not be verified. Check your wallet.');
    pendingByAccount.delete(sent.quote.account);
    setPending(undefined);
    setMessage(`${receipt.status==='success'?'Confirmed':'Reverted'} · ${sent.hash}`);
    await Promise.all([market.refetch(),...(route==='history'?[activity.refetch()]:[])]);
  }
  function review() {
    if (!address||!rpc||!release||!selected||pendingByAccount.has(address)) return;
    void run(async()=>setQuote(await prepareEvle(rpc,release,address,selected,parseAmount(amount,decimals(selected)))));
  }
  function sign() {
    if (!quote||!address||!rpc||!release||!wallet||pendingByAccount.has(address)||signingAccounts.has(address)) return;
    const displayed=quote;
    void run(async()=>{
      signingAccounts.add(address);
      setQuote(undefined);
      try {
        if (!actions.includes(displayed.action)) throw Error('This EVLE operation is currently unavailable.');
        await checkIdleWallet(wallet,address);
        const current=await prepareEvle(rpc,release,address,displayed.action,displayed.amount);
        await checkIdleWallet(wallet,address);
        if (Date.now()>=displayed.expires||current.to!==displayed.to||current.data!==displayed.data||current.gas>displayed.gas) {
          throw Error('The quote changed. Review it again before signing.');
        }
        const hash=await wallet.sendTransaction({account:address,to:current.to,data:current.data,value:0n,
          gas:displayed.gas,chain:wallet.chain!});
        const sent={hash,quote:displayed};
        pendingByAccount.set(address,sent);
        setPending(sent);
        await confirm(sent);
      } finally {signingAccounts.delete(address);}
    });
  }

  return <section className="section-block">
    <h2>Erolend Virtual Liquidity Engine</h2>
    {!release?<p>Native USDC lending against WHYPE is closed pending risk-source activation.</p>:!state?
      <p>{market.isError?'Market data could not be verified.':address&&!correctNetwork?'Switch to Elysium Mainnet.':'Checking market…'}</p>:<>
      <dl className="detail-grid">
        <dt>Lender assets</dt><dd>{usdc(state.assets)}</dd><dt>Available cash</dt><dd>{usdc(state.cash)}</dd>
        <dt>Outstanding market debt</dt><dd>{usdc(state.debt)}</dd>
        <dt>Current borrow model APR</dt><dd>{state.risk?formatUnits(state.apr,2)+'%':'Unavailable'}</dd>
        <dt>Supply model APR at current utilization</dt><dd>{state.supplyApr===null?'Unavailable':formatUnits(state.supplyApr,2)+'%'}</dd>
        {route==='markets'&&<><dt>Lifetime protocol fees paid by borrowers</dt><dd>{usdc(state.revenue)}</dd>
          <dt>Realized bad debt</dt><dd>{usdc(state.badDebt)}</dd></>}
        {address&&<><dt>Your supplied assets</dt><dd>{usdc(state.positionAssets)}</dd>
          <dt>Your WHYPE collateral</dt><dd>{formatUnits(state.collateral,18)} WHYPE</dd>
          <dt>Your outstanding debt</dt><dd>{usdc(state.owed)}</dd>
          <dt>Borrow limit</dt><dd>{state.risk?usdc(state.risk[1]):'Unavailable'}</dd></>}
      </dl>
      {!approvedRisk&&<p>New borrowing is unavailable pending verified pricing, sequencer health, and liquidation capacity.</p>}
      {(!state.supplyOpen||!approvedSource)&&<p>Supply is closed. Existing lenders can withdraw available cash.</p>}
      {route==='history'&&address&&(activity.isError?<p>Recent market activity is unavailable.</p>:activity.isPending?<p>Checking recent EVLE activity…</p>:
        activity.data?.length?<ul>{activity.data.map(log=><li key={log.transactionHash+':'+log.logIndex}>
          {log.eventName} · <a href={'https://elysium.kinetiq.xyz/tx/'+log.transactionHash}>Transaction</a></li>)}</ul>:
          <p>No confirmed EVLE activity in the latest 2,000 blocks.</p>)}
      {!address&&<button className="text-button" onClick={connect}>Connect wallet</button>}
      {address&&route!=='history'&&selected&&<div className="actions">
        <label className="field">Operation<select value={selected} disabled={busy||Boolean(pending)} onChange={event=>{
          setOperation(event.target.value as EvleAction);setAmount('');setQuote(undefined);
        }}>{actions.map(action=><option key={action} value={action}>{evleLabels[action]}</option>)}</select></label>
        <label className="field">{selected==='withdraw'?'Lender shares':'Amount'}<input inputMode="decimal" value={amount}
          disabled={busy||Boolean(pending)} onChange={event=>setAmount(event.target.value)}/></label>
        {selected==='withdraw'&&<button className="text-button" disabled={busy||Boolean(pending)}
          onClick={()=>setAmount(formatUnits(state.supplyShares,18))}>All lender shares</button>}
        <button className="button secondary" disabled={!wallet||busy||Boolean(pending)} onClick={review}>Review operation</button>
      </div>}
    </>}
    {message&&<p className="notice" role="status">{message}</p>}
    {pending&&!busy&&<button className="text-button" onClick={()=>void run(()=>confirm(pending))}>Check receipt</button>}
    {quote&&<Dialog title={quote.label} onClose={()=>setQuote(undefined)}>
      <p>Elysium Mainnet · {formatUnits(quote.amount,decimals(quote.action))} {quote.action==='withdraw'?'lender shares':decimals(quote.action)===18?'WHYPE':'USDC'}</p>
      <p>Target {quote.to}</p><p>Estimated gas {quote.gas.toLocaleString()}</p>
      <button className="button primary" onClick={sign}>Continue in wallet</button>
    </Dialog>}
  </section>;
}
