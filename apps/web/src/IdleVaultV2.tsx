import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { encodeFunctionData, erc20Abi, formatUnits, isAddressEqual, zeroAddress,
  type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { mainnet } from '@elysium/config';
import { parseAmount } from '@elysium/sdk';
import { Dialog, Empty } from './Ui';
import { checkIdleWallet, factoryAbi, idleRelease, idleVaultAbi, readIdleV2 } from './idleV2';

type Props={address?:Address;rpc?:PublicClient;wallet?:WalletClient;correctNetwork:boolean;connect:()=>void};
type Action='create'|'deposit'|'withdraw';
type Quote={account:Address;to:Address;data:Hex;value:bigint;gas:bigint;expires:number;label:string;action:Action;amount:bigint};
const sentByOwner=new Map<Address,{hash:Hex;quote:Quote}>();
const signing=new Set<Address>();
const actions={create:'Create vault',deposit:'Deposit',withdraw:'Withdraw'};

export function IdleVaultV2({address,rpc,wallet,correctNetwork,connect}:Props) {
  const [assetIndex,setAssetIndex]=useState(1);
  const [amount,setAmount]=useState('');
  const [quote,setQuote]=useState<Quote>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState(()=>address?sentByOwner.get(address):undefined);
  const working=useRef(false);
  const asset=mainnet.assets[assetIndex];
  const native=asset.symbol==='WHYPE';
  const symbol=native?'HYPE':asset.symbol;
  const read=useQuery({queryKey:['idle-v2',address,asset.address],enabled:Boolean(idleRelease&&rpc&&address&&correctNetwork),
    queryFn:()=>readIdleV2(rpc!,address!,asset),refetchInterval:15_000});
  const history=useQuery({queryKey:['idle-v2-events',read.data?.vault],enabled:Boolean(rpc&&read.data&&read.data.vault!==zeroAddress&&!read.isError),
    refetchInterval:30_000,
    queryFn:async()=>{
      const position=read.data!;
      const toBlock=position.blockNumber-1n;
      const fromBlock=toBlock-1999n>idleRelease!.blockNumber?toBlock-1999n:idleRelease!.blockNumber;
      if (fromBlock>toBlock) return [];
      const logQuery={address:position.vault,fromBlock,toBlock,strict:true} as const;
      const [deposits,withdrawals]=await Promise.all([
        rpc!.getLogs({...logQuery,event:idleVaultAbi.find(e=>e.type==='event'&&e.name==='Deposited')!}),
        rpc!.getLogs({...logQuery,event:idleVaultAbi.find(e=>e.type==='event'&&e.name==='Withdrawn')!}),
      ]);
      return [...deposits.map(event=>({...event,label:'Deposit'})),...withdrawals.map(event=>({...event,label:'Withdrawal'}))]
        .sort((a,b)=>a.blockNumber===b.blockNumber?b.logIndex-a.logIndex:a.blockNumber>b.blockNumber?-1:1);
    }});
  if (!address) return <Empty title="Connect your wallet to manage vaults"><button className="text-button" onClick={connect}>Connect wallet</button></Empty>;
  if (!rpc||!correctNetwork||!idleRelease) return <Empty title="Switch to Elysium Mainnet to manage vaults"/>;
  const account=address;
  const client=rpc;
  const release=idleRelease;
  const position=read.isError?undefined:read.data;

  async function prepare(action:Action,units:bigint):Promise<Quote> {
    const current=await readIdleV2(client,account,asset);
    if (action!=='withdraw'&&!current.open) throw Error('Vault entry is paused.');
    let to=current.vault;
    let data:Hex;
    let value=0n;
    let label=actions[action];
    if (action==='create') {
      if (to!==zeroAddress) throw Error('This vault already exists.');
      to=release.address;
      data=encodeFunctionData({abi:factoryAbi,functionName:'createVault',args:[asset.address]});
    } else {
      if (to===zeroAddress) throw Error('Create your vault first.');
      if (action==='withdraw') {
        if (units>current.idle) throw Error('Amount exceeds available idle funds.');
        data=encodeFunctionData({abi:idleVaultAbi,functionName:'withdraw',args:[units,native]});
      } else if (native) {
        value=units;
        data=encodeFunctionData({abi:idleVaultAbi,functionName:'depositNative'});
      } else if (current.allowance!==units) {
        const allowance=current.allowance===0n?units:0n;
        data=encodeFunctionData({abi:erc20Abi,functionName:'approve',args:[to,allowance]});
        to=asset.address;
        label=allowance===0n?'Reset existing allowance':'Approve exact USDC allowance';
      } else {
        data=encodeFunctionData({abi:idleVaultAbi,functionName:'deposit',args:[units]});
      }
    }
    const request={account,to,data,value};
    if (action==='deposit'&&!native) {
      const token={address:asset.address,abi:erc20Abi,blockTag:'pending'} as const;
      const [balance,allowance]=await Promise.all([
        client.readContract({...token,functionName:'balanceOf',args:[account]}),
        client.readContract({...token,functionName:'allowance',args:[account,current.vault]}),
      ]);
      if (balance<units||allowance!==current.allowance) throw Error('USDC balance or allowance changed. Review a fresh quote.');
    }
    const result=await client.call({...request,blockTag:'pending'});
    if (to===asset.address&&(!result.data||BigInt(result.data)!==1n)) throw Error('USDC did not accept the allowance change.');
    const gas=await client.estimateGas({...request,blockTag:'pending'});
    return {...request,gas,label,action,amount:units,expires:Date.now()+30_000};
  }
  async function run(fn:()=>Promise<void>) {
    if (working.current) return;
    working.current=true;
    setBusy(true);
    setMessage('');
    try {await fn();}
    catch(error) {setMessage(error instanceof Error?error.message:'Operation could not be verified.');}
    finally {working.current=false;setBusy(false);}
  }
  async function confirm(sent:{hash:Hex;quote:Quote}) {
    const receipt=await client.waitForTransactionReceipt({hash:sent.hash,confirmations:2,timeout:30_000});
    const [mined,block]=await Promise.all([client.getTransaction({hash:sent.hash}),client.getBlock({blockNumber:receipt.blockNumber})]);
    if (receipt.transactionHash!==sent.hash||block.hash!==receipt.blockHash||mined.blockHash!==receipt.blockHash||
      !mined.to||!isAddressEqual(mined.to,sent.quote.to)||!isAddressEqual(mined.from,account)||
      mined.value!==sent.quote.value||mined.input!==sent.quote.data) throw Error('The original receipt could not be verified. Check your wallet.');
    sentByOwner.delete(account);
    setPending(undefined);
    setMessage(`${receipt.status==='success'?'Confirmed':'Reverted'} · ${sent.hash}`);
    await read.refetch();
    await history.refetch();
  }
  const review=(action:Action)=>void run(async()=>{
    if (sentByOwner.has(account)) throw Error('Check the pending transaction first.');
    setQuote(await prepare(action,action==='create'?0n:parseAmount(amount,asset.decimals)));
  });
  const sign=()=>void run(async()=>{
    if (!quote||!wallet||pending||sentByOwner.has(account)||signing.has(account)) return;
    const previous=quote;
    setQuote(undefined);
    signing.add(account);
    try {
      await checkIdleWallet(wallet,account);
      const current=await prepare(previous.action,previous.amount);
      await checkIdleWallet(wallet,account);
      if (Date.now()>=previous.expires||current.to!==previous.to||current.data!==previous.data||
        current.value!==previous.value||current.gas>previous.gas) throw Error('The quote changed. Review it again before signing.');
      const hash=await wallet.sendTransaction({account,to:current.to,data:current.data,value:current.value,gas:previous.gas,chain:wallet.chain!});
      const sent={hash,quote:previous};
      sentByOwner.set(account,sent);
      setPending(sent);
      await confirm(sent);
    } finally {signing.delete(account);}
  });
  return <section className="section-block">
    <h2>Personal vaults</h2>
    <p>Idle Vault V2 has not been independently audited. Deposits are held in your vault without yield allocation.</p>
    <label className="field">Asset<select value={assetIndex} disabled={busy||Boolean(pending)} onChange={event=>{
      setAssetIndex(Number(event.target.value));setQuote(undefined);setAmount('');setMessage('');
    }}>{mainnet.assets.map((token,index)=><option key={token.address} value={index}>{token.symbol==='WHYPE'?'HYPE':token.symbol}</option>)}</select></label>
    {!position&&<p>{read.isError?'Vault could not be verified.':'Checking vault status…'}</p>}
    {position&&<>
      {!position.open&&<p>New deposits and vault creation are paused. Owners can withdraw available funds.</p>}
      {position.vault===zeroAddress?position.open&&<button className="button primary" disabled={!wallet||busy||Boolean(pending)}
        onClick={()=>review('create')}>Create vault</button>:<>
        <p>Available to withdraw {formatUnits(position.idle,asset.decimals)} {symbol}</p>
        <label className="field">Amount <input inputMode="decimal" value={amount} disabled={busy||Boolean(pending)} onChange={event=>setAmount(event.target.value)}/></label>
        <div className="actions">
          {position.open&&<button className="button primary" disabled={!wallet||busy||Boolean(pending)} onClick={()=>review('deposit')}>Deposit</button>}
          <button className="button secondary" disabled={!wallet||busy||Boolean(pending)||position.idle===0n} onClick={()=>review('withdraw')}>Withdraw</button>
        </div>
        <h3>Recent confirmed activity</h3>
        {history.isError?<p>Activity unavailable.</p>:history.data?.length?<ul>{history.data.map(event=>
          <li key={event.transactionHash+':'+event.logIndex}>{event.label} {formatUnits(event.args.assets,asset.decimals)} {symbol}{' '}
            <a href={mainnet.explorerUrl+'/tx/'+event.transactionHash} target="_blank" rel="noreferrer">Transaction</a></li>)}</ul>:
          <p>No vault activity in the latest 2,000 blocks.</p>}
      </>}
    </>}
    {message&&<p role="status">{message}</p>}
    {pending&&!busy&&<button className="text-button" onClick={()=>void run(()=>confirm(pending))}>Check receipt</button>}
    {quote&&<Dialog title={quote.label} onClose={()=>setQuote(undefined)}>
      <p>Target {quote.to}</p><p>Estimated gas {quote.gas.toLocaleString()}</p>
      {quote.action!=='create'&&<p>Requested amount {formatUnits(quote.amount,asset.decimals)} {symbol}</p>}
      {quote.to===asset.address&&<p>Review the vault deposit separately after the allowance confirms.</p>}
      <button className="button primary" disabled={busy} onClick={sign}>Continue in wallet</button>
    </Dialog>}
  </section>;
}
