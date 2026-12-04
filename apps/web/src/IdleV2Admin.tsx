import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatEther, getContractAddress, keccak256, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { Dialog } from './Ui';
import { checkIdleWallet, idleAdmin } from './idleV2';

type Request={from:Address;chainId:number;to?:Address;data:Hex;value:string;gas:string;maxFeePerGas:string;
  nonce?:number;expectedAddress?:Address;activationReserveWei?:string};
type Plan={owner:Address;quoteTime:number;cap:string;spent:string;runtimeHash:Hex;deployment?:Request;activation?:Request};
type Props={address?:Address;rpc?:PublicClient;wallet?:WalletClient;connect:()=>void};
export function IdleV2Admin({address,rpc,wallet,connect}:Props) {
  const [review,setReview]=useState(false);
  const [message,setMessage]=useState('');
  const [hash,setHash]=useState<Hex>();
  const running=useRef(false);
  const plan=useQuery({queryKey:['idle-v2-unsigned'],queryFn:async():Promise<Plan>=>{
    const response=await fetch('/idle-v2-unsigned.json',{cache:'no-store'});
    if (!response.ok) throw Error('Run the unsigned V2 preparation command first.');
    return response.json();
  }});
  const record=plan.data;
  const tx=record?.deployment??record?.activation;
  async function sign() {
    if (!record||!tx||!rpc||!wallet||address!==idleAdmin||hash||running.current) return;
    running.current=true;
    setReview(false);
    try {
      const gas=BigInt(tx.gas);
      const maxFeePerGas=BigInt(tx.maxFeePerGas);
      const total=gas*maxFeePerGas+BigInt(record.spent)+BigInt(tx.activationReserveWei??0);
      if (tx.chainId!==99901||tx.from!==idleAdmin||tx.value!=='0'||total>20_000_000_000_000_000n||
        Date.now()/1000-record.quoteTime>1200||await rpc.getChainId()!==99901) throw Error('Quote expired or exceeds the approved gas cap. Regenerate it.');
      await checkIdleWallet(wallet,idleAdmin);
      const request={account:idleAdmin,to:tx.to,data:tx.data,value:0n};
      const result=await rpc.call(request);
      if (record.deployment) {
        const nonce=await rpc.getTransactionCount({address:idleAdmin,blockTag:'pending'});
        if (nonce!==tx.nonce||!result.data||keccak256(result.data)!==record.runtimeHash||
          getContractAddress({from:idleAdmin,nonce:BigInt(nonce)})!==tx.expectedAddress) throw Error('Deployment quote changed.');
      } else {
        const code=tx.to&&await rpc.getCode({address:tx.to});
        if (!code||keccak256(code)!==record.runtimeHash||
          tx.data!=='0x'+keccak256(new TextEncoder().encode('setDepositsOpen(bool)')).slice(2,10)+'0'.repeat(63)+'1') {
          throw Error('Activation does not match the verified factory.');
        }
      }
      if (await rpc.estimateGas(request)>gas) throw Error('Gas exceeds the reviewed quote.');
      await checkIdleWallet(wallet,idleAdmin);
      const sent=await wallet.sendTransaction({...request,chain:wallet.chain!,gas,maxFeePerGas,maxPriorityFeePerGas:0n,nonce:tx.nonce});
      setHash(sent);
      setMessage('Transaction submitted. Use the confirmed hash to prepare the next release step.');
    } catch(error) {setMessage(error instanceof Error?error.message:'Wallet request failed.');}
    finally {running.current=false;}
  }
  return <section className="section-block">
    <h2>Idle Vault V2 deployment</h2>
    <p>These contracts have not been independently audited.</p>
    {!address&&<button className="button secondary" onClick={connect}>Connect release wallet</button>}
    {address&&address!==idleAdmin&&<p>Switch to {idleAdmin}.</p>}
    {plan.isError&&<p>Unsigned release quote unavailable.</p>}
    {tx&&<p>Maximum transaction fee {formatEther(BigInt(tx.gas)*BigInt(tx.maxFeePerGas))} HYPE.</p>}
    {tx&&address===idleAdmin&&wallet&&!hash&&<button className="button primary" onClick={()=>setReview(true)}>
      {record?.deployment?'Review factory deployment':'Review opening public vaults'}</button>}
    {message&&<p role="status">{message}</p>}
    {hash&&<p><code>{hash}</code></p>}
    {review&&tx&&<Dialog title={record?.deployment?'Confirm factory deployment':'Confirm public deposits'} onClose={()=>setReview(false)}>
      <p>Chain 99901 · Value 0 HYPE</p><p>{tx.to??tx.expectedAddress}</p><p>Calldata hash <code>{keccak256(tx.data)}</code></p>
      <button className="button primary" onClick={()=>void sign()}>Continue in wallet</button>
    </Dialog>}
  </section>;
}
