import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useConnection } from 'wagmi';
import { formatEther, keccak256, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { Dialog } from './Ui';
import { checkIdleWallet, idleAdmin } from './idleV2';
import { idleSubmittedHash, idleWalletError, idleWalletRequest, verifyIdleDeploymentNonce } from './idleV2Submission';
import evleDeployment from '../../../deployments/evle-mainnet.json';

type Request={from:Address;chainId:number;to?:Address;data:Hex;value:string;gas:string;maxFeePerGas:string;
  nonce?:number;expectedAddress?:Address;activationReserveWei?:string};
type Plan={owner:Address;quoteTime:number;cap:string;spent:string;runtimeHash:Hex;deployment?:Request;activation?:Request};
type Props={address?:Address;rpc?:PublicClient;wallet?:WalletClient;connect:()=>void;product?:'evle'|'idle-v2'};
export function IdleV2Admin({address,rpc,wallet,connect,product='idle-v2'}:Props) {
  const evle=product==='evle';
  const limit=evle?3_000_000_000_000_000n:20_000_000_000_000_000n;
  const nonce=evle?2:0;
  const {connector}=useConnection();
  const [review,setReview]=useState(false);
  const [message,setMessage]=useState('');
  const [hash,setHash]=useState<Hex>();
  const [walletError,setWalletError]=useState('');
  const [failed,setFailed]=useState(false);
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const plan=useQuery({queryKey:[product,'unsigned'],enabled:!evle,queryFn:async():Promise<Plan>=>{
    const response=await fetch('/'+product+'-unsigned.json',{cache:'no-store'});
    if (!response.ok) throw Error('Run the unsigned release preparation command first.');
    return response.json();
  }});
  const record=plan.data;
  const tx=evle?undefined:record?.deployment??record?.activation;
  const mark=tx&&`erolend-${product}:99901:${idleAdmin}:${record?.deployment?'create':tx.to}`;
  const saved=mark&&localStorage.getItem(mark);
  async function recover() {
    if (!record?.deployment||!tx||!mark||!rpc||running.current) return;
    running.current=true;
    setBusy(true);
    setMessage('');
    try {
      if (!navigator.locks) throw Error('Use a browser with support for locking the deployment request.');
      await navigator.locks.request(`erolend-idle-v2:${idleAdmin}`,{ifAvailable:true},async lock=>{
        if (!lock) throw Error('Close the prior wallet request before continuing.');
        if (localStorage.getItem(mark)!=='awaiting-wallet') throw Error('The previous request status changed. Reload and check it.');
        await verifyIdleDeploymentNonce(rpc,idleAdmin,tx.nonce,tx.expectedAddress,nonce);
        localStorage.removeItem(mark);
        setWalletError('');
        setMessage('Both Elysium RPCs confirm the original nonce is unused and the factory address is empty. You can review deployment again.');
      });
    } catch(error) {
      setMessage(error instanceof Error?error.message:'Could not reconcile the previous request.');
    } finally {
      running.current=false;
      setBusy(false);
    }
  }
  async function sign() {
    if (!record||!tx||!mark||!rpc||!wallet||address!==idleAdmin||hash||running.current) return;
    running.current=true;
    setBusy(true);
    setReview(false);
    setMessage('');
    setWalletError('');
    setFailed(false);
    try {
      if (!navigator.locks) throw Error('Use a browser with support for locking the deployment request.');
      await navigator.locks.request(`erolend-idle-v2:${idleAdmin}`,{ifAvailable:true},async lock=>{
        if (!lock) throw Error('A wallet request is already open in another tab.');
        const gas=BigInt(tx.gas);
        const ceiling=BigInt(tx.maxFeePerGas);
        const prior=localStorage.getItem(mark);
        if (prior) {
          if (prior!=='awaiting-wallet') setHash(idleSubmittedHash(prior));
          throw Error('A deployment or activation request was already sent or its result is unknown. Check your wallet activity before continuing.');
        }
        const total=gas*ceiling+BigInt(record.spent)+BigInt(tx.activationReserveWei??0);
        if (tx.chainId!==99901||tx.from!==idleAdmin||tx.value!=='0'||total>limit||
          Date.now()/1000-record.quoteTime>1200||await rpc.getChainId()!==99901) throw Error('Quote expired or exceeds the approved gas cap. Regenerate it.');
        await checkIdleWallet(wallet,idleAdmin);
        const provider=await connector?.getProvider() as {request?: (request:{method:string;params:unknown[]})=>Promise<unknown>}|undefined;
        if (record.deployment&&!provider?.request) throw Error('Connect an injected wallet that supports contract deployment.');
        const request={account:idleAdmin,to:tx.to,data:tx.data,value:0n};
        const result=await rpc.call(request);
        if (record.deployment) {
          if (!tx.expectedAddress||tx.to!==undefined||!result.data||keccak256(result.data)!==record.runtimeHash) throw Error('Deployment quote changed.');
        } else {
          const code=tx.to&&await rpc.getCode({address:tx.to});
          if (!code||keccak256(code)!==record.runtimeHash||
            tx.data!=='0x'+keccak256(new TextEncoder().encode('setDepositsOpen(bool)')).slice(2,10)+'0'.repeat(63)+'1') {
            throw Error('Activation does not match the verified factory.');
          }
        }
        const [networkPrice,block]=await Promise.all([rpc.getGasPrice(),rpc.getBlock()]);
        const base=block.baseFeePerGas??0n;
        const price=networkPrice>base?networkPrice:base;
        const gasPrice=(price*12n+9n)/10n;
        if (record.deployment&&(gasPrice<=0n||gasPrice>ceiling)) throw Error('Network fees exceed the reviewed quote. Regenerate it.');
        if (await rpc.estimateGas({...request,...(record.deployment?{gasPrice}:{}),blockTag:'pending'})>gas) {
          throw Error('Gas exceeds the reviewed quote.');
        }
        await checkIdleWallet(wallet,idleAdmin);
        if (record.deployment) await verifyIdleDeploymentNonce(rpc,idleAdmin,tx.nonce,tx.expectedAddress,nonce);
        const payload=idleWalletRequest({from:idleAdmin,to:tx.to,data:tx.data,gas,gasPrice,nonce:tx.nonce});
        localStorage.setItem(mark,'awaiting-wallet');
        let sent:Hex;
        try {
          sent=record.deployment?idleSubmittedHash(await provider!.request!({method:'eth_sendTransaction',params:[payload]})):
            await wallet.sendTransaction({...request,chain:wallet.chain!,gas,maxFeePerGas:ceiling,maxPriorityFeePerGas:0n});
        } catch(error) {
          const detail=idleWalletError(error);
          setWalletError(detail.detail);
          if (detail.rejected||detail.unsupported) {
            localStorage.removeItem(mark);
            setFailed(true);
            throw Error(detail.rejected?'The wallet declined the request. You can review and retry.':
              'This wallet rejected the deployment format. Try a wallet that supports contract creation.');
          }
          throw Error('The wallet did not confirm whether it submitted the request. Check wallet activity before retrying.');
        }
        localStorage.setItem(mark,sent);
        setHash(sent);
        setMessage('Transaction submitted. Use the confirmed hash to prepare the next release step.');
      });
    } catch(error) {setMessage(error instanceof Error?error.message:'Wallet request failed.');}
    finally {running.current=false;setBusy(false);}
  }
  return <section className="section-block">
    <h2>{evle?'Closed EVLE market deployment':'Idle Vault V2 deployment'}</h2>
    <p>These contracts have not been independently audited.</p>
    {evle&&<p>Deployment confirmed at {evleDeployment.address}. Supply and borrowing remain closed.</p>}
    {!address&&<button className="button secondary" onClick={connect}>Connect release wallet</button>}
    {address&&address!==idleAdmin&&<p>Switch to {idleAdmin}.</p>}
    {plan.isError&&<p>Unsigned release quote unavailable.</p>}
    {tx&&<p>Maximum transaction fee {formatEther(BigInt(tx.gas)*BigInt(tx.maxFeePerGas))} HYPE.</p>}
    {tx&&address===idleAdmin&&wallet&&!hash&&(!saved||busy)&&<button className="button primary" disabled={busy} onClick={()=>setReview(true)}>
      {busy?'Waiting for wallet…':failed?'Retry wallet confirmation':evle?'Review closed market deployment':
        record?.deployment?'Review factory deployment':'Review opening public vaults'}</button>}
    {message&&<p role="status">{message}</p>}
    {!message&&saved==='awaiting-wallet'&&!busy&&<p role="status">A previous wallet request has no confirmed outcome. Check wallet activity before continuing.</p>}
    {record?.deployment&&saved==='awaiting-wallet'&&rpc&&
      <button className="button secondary" disabled={busy} onClick={()=>void recover()}>Check previous request and unlock</button>}
    {walletError&&<details><summary>Wallet RPC details</summary><p>{walletError}</p></details>}
    {(hash||(saved&&saved!=='awaiting-wallet'))&&<p><code>{hash??saved}</code></p>}
    {review&&tx&&<Dialog title={evle?'Confirm closed market deployment':record?.deployment?'Confirm factory deployment':'Confirm public deposits'} onClose={()=>setReview(false)}>
      <p>Chain 99901 · Value 0 HYPE</p><p>{tx.to??tx.expectedAddress}</p><p>Calldata hash <code>{keccak256(tx.data)}</code></p>
      <button className="button primary" onClick={()=>void sign()}>Continue in wallet</button>
    </Dialog>}
  </section>;
}
