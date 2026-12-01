import { createPublicClient, createWalletClient, http, keccak256, encodeAbiParameters } from 'viem';
import { LocalJournal } from './journal.ts';

const endpoint = new URL(process.env.ELYSIUM_LOCAL_TEST_RPC || 'http://127.0.0.1:8545');
if (process.env.ELYSIUM_ALLOW_LOCAL_PROBE !== '1' || endpoint.protocol !== 'http:'
  || !['127.0.0.1','localhost'].includes(endpoint.hostname) || endpoint.username || endpoint.password
  || endpoint.pathname !== '/' || endpoint.search || endpoint.hash) throw Error('Disposable loopback probe is disabled');
const rpc = createPublicClient({transport:http(endpoint.href,{retryCount:0})});
const wallet = createWalletClient({transport:http(endpoint.href,{retryCount:0})});
if (await rpc.getChainId() !== 31337 || !/^anvil\//i.test(await rpc.request({method:'web3_clientVersion'}))) {
  throw Error('Expected an Anvil chain with ID 31337');
}
const genesis = await rpc.getBlock({ blockNumber:0n });
const [account] = await wallet.getAddresses();
if (!account || !genesis.hash) throw Error('Anvil account or chain identity unavailable');
const maxFeePerGas = 5_000_000_000n;
const gas = 21_000n;
const intent = keccak256(encodeAbiParameters([{type:'address'},{type:'uint256'},{type:'bytes'}],[account,0n,'0x']));
const journal = new LocalJournal(process.env.ELYSIUM_LOCAL_JOURNAL || '.tools/execution-probe.sqlite');
const id = process.argv[2];
if (!id) throw Error('Supply an explicit local probe job ID');
const scope = '31337:' + endpoint.origin + ':' + genesis.hash;
try {
  const pendingNonce = await rpc.getTransactionCount({address:account,blockTag:'pending'});
  const tip = await rpc.getBlock();
  const tipAge = Math.abs(Date.now()/1000 - Number(tip.timestamp));
  if (tipAge > 120) throw Error('Mine a fresh block on the disposable chain first');
  // Receipt recovery stays available when the current fee is above the submission budget.
  if (!journal.get(id) && (await rpc.getGasPrice() > maxFeePerGas ||
    await rpc.getBalance({address:account}) < gas*maxFeePerGas)) {
    throw Error('Local probe exceeds gas budget or account balance');
  }
  const reservation = journal.reserve(scope,id,account,BigInt(pendingNonce),intent);
  if (reservation.newReservation) {
    const hash = await wallet.sendTransaction({account,to:account,value:0n,data:'0x',gas,gasPrice:maxFeePerGas,
      nonce:pendingNonce,chain:null});
    journal.submitted(id,hash);
  }
  const job = journal.get(id);
  const latest = await rpc.getBlockNumber({cacheTime:0});
  const receiptByHash = async hash => rpc.getTransactionReceipt({hash}).catch(error => {
    if (error.name !== 'TransactionReceiptNotFoundError') throw error;
    return null;
  });
  let receipt = job.hash ? await receiptByHash(job.hash) : null;
  const txByHash = async hash => rpc.getTransaction({hash}).catch(error => {
    if (error.name !== 'TransactionNotFoundError') throw error;
    return null;
  });
  let tx = job.hash ? await txByHash(job.hash) : null;
  const nextNonce = await rpc.getTransactionCount({address:account,blockTag:'pending'});
  if (!receipt && BigInt(nextNonce) > BigInt(job.nonce)) {
    for (let depth=0n; depth<12n && depth<=latest && !receipt; depth++) {
      const current = await rpc.getBlock({blockNumber:latest-depth,includeTransactions:true});
      const candidate = current.transactions.find(t=>t.from.toLowerCase()===job.sender && String(t.nonce)===job.nonce);
      if (candidate) {
        receipt = await receiptByHash(candidate.hash);
        if (receipt) tx = candidate;
      }
    }
  }
  const ref = receipt?.blockNumber ?? (job.block === null ? null : BigInt(job.block));
  const canonicalBlockHash = ref === null || ref>latest ? null : (await rpc.getBlock({blockNumber:ref})).hash;
  const witness = tx ? {hash:tx.hash,sender:tx.from,nonce:String(tx.nonce),
    intent:tx.to ? keccak256(encodeAbiParameters([{type:'address'},{type:'uint256'},{type:'bytes'}],[tx.to,tx.value,tx.input])) : 'contract-creation',
    ...(receipt ? {receipt:{block:Number(receipt.blockNumber),blockHash:receipt.blockHash,success:receipt.status==='success'}} : {})} : undefined;
  console.log(JSON.stringify(journal.reconcile(id,{head:Number(latest),pendingNonce:String(nextNonce),
    canonicalBlockHash,transaction:witness})));
} finally {
  journal.close();
}
