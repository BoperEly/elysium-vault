import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPublicClient, createWalletClient, http } from 'viem';

const endpoint = 'http://127.0.0.1:8546';
const rpc = createPublicClient({transport:http(endpoint,{retryCount:0})});
assert.equal(await rpc.getChainId(),31337);
assert.match(await rpc.request({method:'web3_clientVersion'}),/^anvil\//i);
const wallet = createWalletClient({transport:http(endpoint,{retryCount:0})});
const [account] = await wallet.getAddresses();
assert.ok(account);
const folder = await mkdtemp(join(tmpdir(),'elysium-probe-'));
const journal = join(folder,'jobs.sqlite');
const run = id => JSON.parse(execFileSync(process.execPath,['executor/src/local-probe.mjs', id], {
  encoding:'utf8', env:{...process.env,ELYSIUM_ALLOW_LOCAL_PROBE:'1',ELYSIUM_LOCAL_TEST_RPC:endpoint,ELYSIUM_LOCAL_JOURNAL:journal},
}).trim());
await rpc.request({method:'evm_mine',params:[]});
const snapshot = await rpc.request({method:'evm_snapshot',params:[]});
let restored = false;
try {
  await rpc.request({method:'evm_setAutomine',params:[false]});
  const first = run('replacement');
  assert.equal(first.state,'submitted');
  assert.equal(run('replacement').hash,first.hash);
  const replacement = await wallet.sendTransaction({account,to:account,value:0n,data:'0x',
    nonce:Number(first.nonce),gas:21000n,gasPrice:6_000_000_000n,chain:null});
  assert.notEqual(replacement,first.hash);
  await rpc.request({method:'evm_mine',params:[]});
  const mined = run('replacement');
  assert.equal(mined.state,'mined');
  assert.equal(mined.hash,replacement);
  await rpc.request({method:'anvil_mine',params:['0x2']});
  assert.equal(run('replacement').state,'confirmed');
  restored = await rpc.request({method:'evm_revert',params:[snapshot]});
  assert.equal(restored,true);
  assert.equal(run('replacement').state,'reorged');
  console.log('Anvil 31337 confirmed durable idempotency, same-nonce replacement, three confirmations and orphan recovery.');
} finally {
  if (!restored) await rpc.request({method:'evm_revert',params:[snapshot]});
  await rpc.request({method:'evm_setAutomine',params:[true]});
  await unlink(journal).catch(error=>{if(error.code!=='ENOENT') throw error;});
  await rmdir(folder);
}
