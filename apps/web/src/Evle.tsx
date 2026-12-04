import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { formatUnits, getAddress, isAddress, isAddressEqual, zeroAddress, type Address, type Hex,
  type PublicClient, type WalletClient } from 'viem';
import { parseAmount } from '@elysium/sdk';
import { evleAbi, evleLabels, hasApprovedEvleRisk, prepareEvle, readEvle, type EvleAction, type EvleRelease } from '../../../packages/sdk/src/evle';
import { checkIdleWallet } from './idleV2';
import { TokenIcon } from './AssetIcons';
import { Dialog, Empty, Status } from './Ui';
import deployment from '../../../deployments/evle-mainnet.json';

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
type Props={route:string;address?:Address;rpc?:PublicClient;wallet?:WalletClient;correctNetwork:boolean;connect:()=>void;catalog?:boolean};
type Quote=Awaited<ReturnType<typeof prepareEvle>>;
type Pending={hash:Hex;quote:Quote};
const pendingByAccount=new Map<Address,Pending>();
const signingAccounts=new Set<Address>();
const viewAddress='0x0000000000000000000000000000000000000001';
const decimals=(action:EvleAction)=>action==='withdraw'||action==='addCollateral'||action==='removeCollateral'?18:6;
const usdc=(amount:bigint)=>formatUnits(amount,6)+' USDC';
const percent=(bps:bigint)=>formatUnits(bps,2)+'%';

function MarketAsset({collateral=false}:{collateral?:boolean}) {
  return <span className="pair-token"><TokenIcon chainId={deployment.chainId}
    address={collateral?deployment.collateralAsset:deployment.loanAsset}/>{collateral?'WHYPE':'USDC'}</span>;
}

export function Evle({route,address,rpc,wallet,correctNetwork,connect,catalog=false}:Props) {
  const release=evleRelease;
  const [operation,setOperation]=useState<EvleAction>(route==='borrow'?'borrow':'supply');
  const [amount,setAmount]=useState('');
  const [quote,setQuote]=useState<Quote>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('');
  const [details,setDetails]=useState(false);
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

  const borrowing=route==='borrow';
  const portfolio=route==='portfolio';
  const history=route==='history';
  const supplyOpen=Boolean(state?.supplyOpen&&approvedSource);
  const borrowOpen=Boolean(state?.borrowingOpen&&approvedRisk&&state.cash>=1_000_000n&&state.risk![2]>state.debt+999_999n);
  const open=borrowing?borrowOpen:supplyOpen;
  const status=open?'Open':state?'Coming soon':market.isError?'Data unavailable':'Checking market';
  const supplyApr=supplyOpen&&state?.supplyApr!=null?percent(state.supplyApr):'—';
  const borrowApr=borrowOpen&&state?percent(state.apr):'—';
  const liquidity=state?usdc(state.cash):'—';
  const ltv=state?percent(BigInt(deployment.parameters.borrowLtvBps)):'—';
  const supplied=state?usdc(state.assets):'—';
  const matches=search.trim().toLowerCase().split(/\s+/).every(word=>'usdc whype usd coin wrapped hype erolend market lending'.includes(word))&&
    (!filter||(filter==='open'?open:filter==='liquid'?(state?.cash??0n)>0n:status==='Coming soon'));
  const action=borrowing?'Borrow':'Supply';
  const canStart=open&&(!address||actions.includes(borrowing?'borrow':'supply'));
  const openDetails=()=>{setAmount('');setDetails(true);};

  return <section className={`native-market ${borrowing?'borrow-content':'discovery'}`} aria-label={borrowing?'Borrow markets':'Erolend Market'}>
    <div className="section-heading market-intro"><div>
      <h2>{history?'Market activity':portfolio?'Erolend positions':borrowing?'Borrow against WHYPE':route==='earn'?'USDC Lending':'Native USDC Market'}</h2>
      {!history&&!portfolio&&<p>{borrowing?'Use WHYPE as collateral to borrow USDC.':'Supply USDC directly to the Erolend Market.'}</p>}
    </div>{!history&&!portfolio&&<Status>{status}</Status>}</div>
    {history?(!address?<button className="button secondary" onClick={connect}>Connect wallet</button>:
      activity.isError?<Empty title="Recent activity is unavailable"/>:activity.isPending?<p>Checking recent activity…</p>:
      activity.data?.length?<div className="table-frame"><table aria-label="Recent market activity"><thead><tr><th>Activity</th><th>Transaction</th></tr></thead>
        <tbody>{activity.data.map(log=><tr key={log.transactionHash+':'+log.logIndex}><td>{{Supplied:'Supply',Withdrawn:'Withdrawal',Borrowed:'Borrow',Repaid:'Repayment',CollateralChanged:'Collateral update',Liquidated:'Liquidation'}[log.eventName]}</td>
          <td><a className="text-button" href={'https://elysium.kinetiq.xyz/tx/'+log.transactionHash}>View transaction</a></td></tr>)}</tbody></table></div>:
      <Empty title="No recent market activity"/>):portfolio?
      <div className="table-frame"><table className="native-position-table" aria-label="Erolend positions"><thead><tr><th>Market</th><th>Supplied</th><th>Collateral</th><th>Borrowed</th><th aria-label="Actions"/></tr></thead>
        <tbody><tr><th scope="row"><MarketAsset/></th><td>{address&&state?usdc(state.positionAssets):'—'}</td>
          <td>{address&&state?formatUnits(state.collateral,18)+' WHYPE':'—'}</td><td>{address&&state?usdc(state.owed):'—'}</td>
          <td><button className="text-button" onClick={address?openDetails:connect}>{address?'Details':'Connect wallet'}</button></td></tr></tbody></table></div>:
      <>
        {!catalog&&<div className="market-toolbar borrow-toolbar">
          <label className="input-with-icon"><Search aria-hidden="true"/><input type="search" aria-label={borrowing?'Search borrow markets':'Search markets'}
            placeholder="Search assets" value={search} onChange={event=>setSearch(event.target.value)}/></label>
          <select aria-label="Market status filter" value={filter} onChange={event=>setFilter(event.target.value)}>
            <option value="">All markets</option><option value="open">Open</option><option value="soon">Coming soon</option>
            {borrowing&&<option value="liquid">With liquidity</option>}
          </select>
        </div>}
        {matches?<div className="table-frame" tabIndex={0} aria-label={borrowing?'Borrow market table':'Supply market table'}>
          <table className={borrowing?'borrow-table native-borrow-table':'market-table native-supply-table'} aria-label={borrowing?'Borrow markets':'Supply markets'}>
            <thead><tr>{borrowing?<><th scope="col">Collateral</th><th scope="col" className="borrow-loan">Borrow asset</th><th scope="col" className="borrow-apr">Borrow APR</th>
              <th scope="col">Available liquidity</th><th scope="col">LTV</th></>:<><th scope="col" className="market-name">Asset</th>
              <th scope="col">Supply APR</th><th scope="col">Total supplied</th></>}
              <th scope="col" aria-label="Market actions"/></tr></thead>
            <tbody><tr><th scope="row"><button type="button" className="market-link" onClick={openDetails} aria-haspopup="dialog">
              <MarketAsset collateral={borrowing}/></button>{borrowing&&<small className="borrow-mobile-loan">Borrow USDC<br/>APR {borrowApr}</small>}</th>
              {borrowing?<><td className="borrow-loan"><MarketAsset/></td><td className="borrow-apr">{borrowApr}</td><td>{liquidity}</td><td>{ltv}</td></>:<><td>{supplyApr}</td><td>{supplied}</td></>}
              <td><div className="native-market-actions"><button type="button" className="text-button" onClick={openDetails}>Details</button>
                <button type="button" className="button secondary" disabled={!canStart} onClick={()=>{
                  if (!address) {connect();return;} setOperation(borrowing?'borrow':'supply');openDetails();
                }}>{action}</button></div></td></tr></tbody>
          </table></div>:<Empty title="No matching markets"><button className="button secondary" onClick={()=>{setSearch('');setFilter('');}}>Clear filters</button></Empty>}
        {market.isError&&<p className="market-footer">Market data is temporarily unavailable. <button type="button" className="text-button" onClick={()=>void market.refetch()}>Retry</button></p>}
      </>}
    {details&&!quote&&<Dialog kind="detail-drawer" title={borrowing?'Borrow against WHYPE':portfolio?'Your USDC position':'USDC Lending'} onClose={()=>setDetails(false)}>
      <div className="market-pair"><MarketAsset/>{borrowing&&<MarketAsset collateral/>}<Status>{portfolio?status:open?'Open':'Coming soon'}</Status></div>
      <dl className="detail-grid">{borrowing?<><dt>Borrow APR</dt><dd>{borrowApr}</dd><dt>Available liquidity</dt><dd>{liquidity}</dd><dt>Max LTV</dt><dd>{ltv}</dd></>:
        portfolio?<><dt>USDC supplied</dt><dd>{state?usdc(state.positionAssets):'—'}</dd><dt>WHYPE collateral</dt><dd>{state?formatUnits(state.collateral,18)+' WHYPE':'—'}</dd><dt>USDC borrowed</dt><dd>{state?usdc(state.owed):'—'}</dd></>:
        <><dt>Supply APR</dt><dd>{supplyApr}</dd><dt>Total supplied</dt><dd>{supplied}</dd></>}</dl>
      <a className="text-button" href={borrowing?'/docs/collateral-and-liquidation':'/docs/earn'} onClick={()=>setDetails(false)}>{borrowing?'Collateral and liquidation risks':'About USDC lending'}</a>
      {address&&state&&selected&&<div className="actions">
        <label className="field">Operation<select value={selected} disabled={busy||Boolean(pending)} onChange={event=>{
          setOperation(event.target.value as EvleAction);setAmount('');setQuote(undefined);
        }}>{actions.map(action=><option key={action} value={action}>{evleLabels[action]}</option>)}</select></label>
        <label className="field">{selected==='withdraw'?'Lender shares':'Amount'}<input inputMode="decimal" value={amount}
          disabled={busy||Boolean(pending)} onChange={event=>setAmount(event.target.value)}/></label>
        {selected==='withdraw'&&<button className="text-button" disabled={busy||Boolean(pending)}
          onClick={()=>setAmount(formatUnits(state.supplyShares,18))}>All lender shares</button>}
        <button className="button secondary" disabled={!wallet||busy||Boolean(pending)} onClick={review}>Review operation</button>
      </div>}
    </Dialog>}
    {message&&<p className="notice" role="status">{message}</p>}
    {pending&&!busy&&<button className="text-button" onClick={()=>void run(()=>confirm(pending))}>Check receipt</button>}
    {quote&&<Dialog title={quote.label} onClose={()=>setQuote(undefined)}>
      <p>Elysium Mainnet · {formatUnits(quote.amount,decimals(quote.action))} {quote.action==='withdraw'?'lender shares':decimals(quote.action)===18?'WHYPE':'USDC'}</p>
      <p>Estimated gas {quote.gas.toLocaleString()}</p>
      <button className="button primary" onClick={sign}>Continue in wallet</button>
    </Dialog>}
  </section>;
}
