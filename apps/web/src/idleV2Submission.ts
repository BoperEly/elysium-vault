import { createPublicClient, getContractAddress, http, isAddressEqual, isHex, toHex,
  type Address, type Hex, type PublicClient } from 'viem';

const independentElysium=createPublicClient({transport:http('https://elysium.drpc.org',{timeout:10_000,retryCount:0})});

export async function verifyIdleDeploymentNonce(primary:PublicClient, owner:Address, nonce:number|undefined, factory:Address|undefined, reviewedNonce=0) {
  if (nonce!==reviewedNonce||!factory||!isAddressEqual(getContractAddress({from:owner,nonce:BigInt(reviewedNonce)}),factory)) {
    throw Error('The original deployment nonce or factory address changed.');
  }
  await Promise.all([primary,independentElysium].map(async rpc=>{
    const [chain,latest,pending,code,block]=await Promise.all([
      rpc.getChainId(),rpc.getTransactionCount({address:owner,blockTag:'latest'}),
      rpc.getTransactionCount({address:owner,blockTag:'pending'}),rpc.getCode({address:factory,blockTag:'pending'}),
      rpc.getBlock({blockTag:'pending',includeTransactions:true}),
    ]);
    if (chain!==99901) throw Error('Could not verify both Elysium RPC providers.');
    if (code&&code!=='0x') throw Error('A contract already exists at the reviewed factory address.');
    if (latest!==nonce) throw Error('The release wallet nonce was used. Check confirmed wallet history before continuing.');
    if (pending!==nonce||block.transactions.some(tx=>isAddressEqual(tx.from,owner))) {
      throw Error('A release-wallet transaction is pending. Wait for it to settle.');
    }
  }));
}

export function idleWalletRequest({from,to,data,gas,gasPrice,nonce}:{
  from:Address;to?:Address;data:Hex;gas:bigint;gasPrice:bigint;nonce?:number;
}) {
  return {from,...(to?{to}:{}),data,value:'0x0' as const,gas:toHex(gas),gasPrice:toHex(gasPrice),
    ...(nonce===undefined?{}:{nonce:toHex(nonce)})};
}

export function idleWalletError(error:unknown) {
  const visited=new Set<unknown>();
  const messages=new Set<string>();
  const codes=new Set<number>();
  const inspect=(value:unknown)=>{
    if (!value||visited.has(value)||visited.size>=12) return;
    visited.add(value);
    if (typeof value==='string') {messages.add(value);return;}
    if (typeof value!=='object') return;
    const item=value as Record<string,unknown>;
    if (typeof item.code==='number') codes.add(item.code);
    for (const key of ['message','details','originalError','cause','error','data']) inspect(item[key]);
  };
  inspect(error);
  const detail=[...messages].reverse().join(' · ').slice(0,450);
  const rejected=codes.has(4001)||/user (?:reject|denied|declined)|request rejected by (?:the )?user/i.test(detail);
  const unsupported=[4200,-32601,-32602].some(code=>codes.has(code));
  const raw=[...codes].map(code=>String(code)).join(', ');
  return {rejected,unsupported,detail:[raw&&`RPC ${raw}`,detail].filter(Boolean).join(' · ')};
}

export function idleSubmittedHash(value:unknown):Hex {
  if (!isHex(value)||value.length!==66) throw Error('The wallet did not return a transaction hash.');
  return value;
}
