import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BaseError, formatUnits, UserRejectedRequestError, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { confirmKinlendMainnet, getKinlendRelease, kinlendOperations, parseAmount, prepareKinlendMainnet,
  readKinlendExecutionLimit, sendKinlendMainnet, type KinlendOperation } from '@elysium/sdk';
import { Dialog } from './Ui';

type Props = { address:Address; rpc:PublicClient; wallet?:WalletClient; marketId:Hex; symbol:string; collateralDecimals:number;
  refresh:()=>Promise<unknown> };
type Quote = Awaited<ReturnType<typeof prepareKinlendMainnet>>;
type Submitted = Awaited<ReturnType<typeof sendKinlendMainnet>>;
const submittedByAccount=new Map<Address,Submitted>();
const signingAccounts=new Set<Address>();
const operationKeys=Object.keys(kinlendOperations) as KinlendOperation[];
const messageFor=(error:unknown)=>{
  if (error instanceof BaseError && error.walk(cause=>cause instanceof UserRejectedRequestError) instanceof UserRejectedRequestError) {
    return 'Request declined in your wallet.';
  }
  return error instanceof BaseError?error.shortMessage:error instanceof Error?error.message:'The operation could not be verified.';
};

export function KinlendOperationForm({address,rpc,wallet,marketId,symbol,collateralDecimals,refresh}:Props) {
  const [operation,setOperation]=useState<KinlendOperation>('collateral');
  const [amount,setAmount]=useState('');
  const [quote,setQuote]=useState<Quote>();
  const [pending,setPending]=useState(submittedByAccount.get(address));
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const working=useRef(false);
  const release=getKinlendRelease(marketId,operation);
  const selected={marketId,operation,account:address};
  const full=operation==='redeem'||operation==='repayAll';
  const usesCollateral=operation==='collateral'||operation==='withdrawDebtFree'||operation==='withdrawLeveraged';
  const asset=usesCollateral?symbol:'USDC';
  const limit=useQuery({queryKey:['kinlend-execution',address,marketId,operation],enabled:Boolean(release.approval),refetchInterval:15_000,
    queryFn:()=>readKinlendExecutionLimit(rpc,selected)});
  const units=usesCollateral?(limit.data?.position.collateralDecimals??collateralDecimals):6;
  const format=(value:bigint)=>`${formatUnits(value,units)} ${asset}`;
  const exclusive=async (run:()=>Promise<void>)=>{
    if (working.current) return;
    working.current=true;
    setBusy(true);
    try { await run(); }
    catch(error) { setMessage(messageFor(error)); }
    finally { working.current=false; setBusy(false); }
  };

  const review=(event:FormEvent)=>{
    event.preventDefault();
    if (!release.approval||pending||submittedByAccount.has(address)) return;
    void exclusive(async()=>{
      setMessage('');
      setQuote(await prepareKinlendMainnet(rpc,{...selected,amount:full?0n:parseAmount(amount,units)}));
    });
  };
  const confirm=async (transaction:Submitted)=>{
    try {
      const receipt=await confirmKinlendMainnet(rpc,transaction.hash,transaction.quote);
      submittedByAccount.delete(address);
      setPending(undefined);
      setMessage(`${receipt.status==='success'?'Confirmed on Elysium.':'Reverted on Elysium.'} ${transaction.hash}`);
      await Promise.allSettled([refresh(),limit.refetch()]);
    } catch(error) {
      setMessage(`${messageFor(error)} Check the wallet before retrying. ${transaction.hash}`);
    }
  };
  const sign=()=>{
    if (!quote||!wallet||pending||submittedByAccount.has(address)||signingAccounts.has(address)) return;
    const displayed=quote;
    void exclusive(async()=>{
      setQuote(undefined);
      signingAccounts.add(address);
      try {
        const transaction=await sendKinlendMainnet(rpc,wallet,displayed);
        submittedByAccount.set(address,transaction);
        setPending(transaction);
        setMessage(`Waiting for confirmation. ${transaction.hash}`);
        await confirm(transaction);
      } finally {
        signingAccounts.delete(address);
      }
    });
  };

  return <>
    <form className="actions" onSubmit={review}>
      <label className="field">Operation<select value={operation} disabled={busy||Boolean(pending)} onChange={event=>{
        setOperation(event.target.value as KinlendOperation);setAmount('');setQuote(undefined);setMessage('');
      }}>
        {operationKeys.map(key=><option key={key} value={key}>{kinlendOperations[key]}</option>)}
      </select></label>
      {release.reason&&<p>{release.reason}</p>}
      {release.approval&&<>
        {limit.isError?<p>Executable amount unavailable. <button type="button" className="text-button" onClick={()=>void limit.refetch()}>Retry</button></p>:
          limit.data&&<p>Executable limit {format(limit.data.limit)} · Wallet balance {format(limit.data.walletBalance)}</p>}
        {!full&&<label className="field">Amount <input inputMode="decimal" value={amount} onChange={event=>setAmount(event.target.value)}
          disabled={busy||Boolean(pending)}/></label>}
        {!full&&Boolean(limit.data?.limit)&&!limit.isError&&<button type="button" className="text-button"
          disabled={busy||Boolean(pending)} onClick={()=>setAmount(formatUnits(limit.data!.limit,units))}>Max</button>}
        {operation==='supply'&&<p>Future withdrawals depend on available market liquidity.</p>}
        <button type="submit" className="button secondary" disabled={busy||Boolean(pending)||!wallet||limit.isError||!limit.data?.limit}>
          Review operation
        </button>
      </>}
    </form>
    {message&&<p className="notice" role="status" style={{overflowWrap:'anywhere'}}>{message}</p>}
    {pending&&!busy&&<button type="button" className="text-button" onClick={()=>void exclusive(()=>confirm(pending))}>Check receipt</button>}
    {quote&&<Dialog title={kinlendOperations[quote.operation]} onClose={()=>{if(!busy)setQuote(undefined);}}>
      <p>Kinlend · {symbol} / USDC on Elysium Mainnet</p>
      {quote.approval===undefined?<p>Quoted settlement {format(quote.settlementAmount)}</p>:
        <p>{quote.approval===0n?'Reset the existing token allowance.':`Approve exactly ${format(quote.approval)}.`} Review settlement separately.</p>}
      <p>Estimated gas {quote.gas.toLocaleString()} · Review by {new Date(quote.expiresAt*1000).toLocaleTimeString()}</p>
      <p style={{overflowWrap:'anywhere'}}>Target {quote.to}</p><p style={{overflowWrap:'anywhere'}}>Position owner {quote.account}</p>
      <button type="button" className="button primary" disabled={busy||!wallet} onClick={sign}>Continue in wallet</button>
    </Dialog>}
  </>;
}
