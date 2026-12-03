import { readFile } from 'node:fs/promises';
import { createPublicClient, encodeDeployData, erc20Abi, getAddress, http, isAddress, keccak256, zeroAddress } from 'viem';

const load = async path => JSON.parse(await readFile(new URL(path, import.meta.url)));
const manifest = await load('../../deployments/mainnet.json');
if (manifest.chainId !== 99901 || manifest.factory || manifest.depositsEnabled || manifest.strategiesEnabled) {
  throw Error('Expected the locked Mainnet manifest.');
}

const roles = ['EROLEND_GOVERNANCE', 'EROLEND_GUARDIAN', 'EROLEND_REVIEWER'].map(name => {
  const address = process.env[name];
  if (!address || !isAddress(address) || address.toLowerCase() === zeroAddress) throw Error(`Set ${name} to a public address.`);
  return getAddress(address);
});
const review = process.env.EROLEND_REVIEW_COMMITMENT;
if (new Set(roles).size !== 3 || !/^0x[\da-f]{64}$/i.test(review ?? '') || BigInt(review) === 0n) {
  throw Error('Use three distinct roles and a nonzero review commitment.');
}

const rpc = createPublicClient({ transport: http(manifest.rpcUrl, { timeout: 12_000, retryCount: 1 }) });
const [chain, block, gasPrice] = await Promise.all([rpc.getChainId(), rpc.getBlock(), rpc.getGasPrice()]);
if (chain !== 99901 || block.number === null || Math.abs(Date.now() / 1000 - Number(block.timestamp)) > 120) {
  throw Error('Mainnet chain or block freshness could not be verified.');
}
const verifiedAssets = await Promise.all(manifest.assets.map(async token => {
  const address = getAddress(token.address);
  const at = { address, blockNumber: block.number };
  const [code, decimals] = await Promise.all([
    rpc.getCode(at), rpc.readContract({ ...at, abi: erc20Abi, functionName: 'decimals' }),
  ]);
  if (!code || decimals !== token.decimals) throw Error(`Could not verify ${token.symbol}.`);
  return { address, decimals, proxyRuntimeHash: keccak256(code) };
}));

const factory = await load('../../out/ErolendVaultFactoryV1.sol/ErolendVaultFactoryV1.json');
const vault = await load('../../out/ErolendVaultV1.sol/ErolendVaultV1.json');
const data = encodeDeployData({ abi: factory.abi, bytecode: factory.bytecode.object, args: [...roles, review] });
const loopback = process.env.EROLEND_V1_ANVIL;
let rehearsal = null;
if (loopback) {
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(loopback)) throw Error('Use a loopback Anvil fork for estimates.');
  const fork = createPublicClient({ transport: http(loopback, { timeout: 30_000, retryCount: 0 }) });
  const [forkChain, client, metadata, [account]] = await Promise.all([
    fork.getChainId(), fork.request({ method: 'web3_clientVersion' }),
    fork.request({ method: 'anvil_nodeInfo' }), fork.request({ method: 'eth_accounts' }),
  ]);
  if (forkChain !== 31337 || !/^anvil\//i.test(client) || Number(metadata.forkConfig.forkBlockNumber) !== 14_825_990 || !account) {
    throw Error('Use the disposable Elysium fork at block 14825990.');
  }
  const gas = await fork.estimateGas({ account, data });
  rehearsal = { forkBlock: 14_825_990, gas, quotedCostWei: gas * gasPrice };
}

console.log(JSON.stringify({
  chainId: chain, quotedAtBlock: block.number, gasPriceWei: gasPrice, verifiedAssets,
  roles: { governance: roles[0], guardian: roles[1], reviewer: roles[2] },
  reviewCommitment: review, depositsOpen: false, admittedStrategies: [], fee: 0,
  factoryRuntimeTemplateHash: keccak256(factory.deployedBytecode.object),
  vaultRuntimeTemplateHash: keccak256(vault.deployedBytecode.object),
  rehearsal, unsigned: { data, value: 0, hash: keccak256(data) },
}, (_, value) => typeof value === 'bigint' ? value.toString() : value, 2));
