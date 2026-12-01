import { readFile, writeFile } from 'node:fs/promises';
import { createWalletClient, createPublicClient, http, getAddress, zeroAddress, parseUnits, numberToHex, isAddress, encodeDeployData } from 'viem';

const url = 'http://127.0.0.1:8545';
const publicClient = createPublicClient({ transport: http(url, { timeout: 12000, retryCount: 0 }) });
const wallet = createWalletClient({ transport: http(url, { timeout: 12000, retryCount: 0 }) });
const version = await publicClient.request({ method: 'web3_clientVersion' });
const chainId = await publicClient.getChainId();
if (chainId !== 31337 || !/anvil/i.test(version)) throw Error('Deployment requires loopback Anvil chain 31337');
const config = JSON.parse(await readFile(new URL('../../deployments/mainnet.json', import.meta.url)));
const [stable, wrapped] = config.assets.map(x => getAddress(x.address.toLowerCase()));
for (const address of [stable, wrapped]) {
  if (!await publicClient.getCode({ address })) throw Error('Canonical token missing. Start an Elysium fork.');
}
const [account] = await wallet.getAddresses();
if (!account) throw Error('Anvil has no unlocked local account');
const fund = async address => publicClient.request({ method: 'anvil_setBalance', params: [address, numberToHex(parseUnits('1000', 18))] });
await fund(account);
if (process.argv[2]) {
  if (!isAddress(process.argv[2])) throw Error('Invalid local wallet address');
  await fund(process.argv[2]);
}
const deploy = async (name, args) => {
  const artifact = JSON.parse(await readFile(new URL(`../../out/${name}.sol/${name}.json`, import.meta.url)));
  const data = encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode.object, args });
  const gas = await publicClient.estimateGas({ data, account });
  const hash = await wallet.sendTransaction({ data, account, gas: gas * 12n / 10n, chain: null });
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 30000 });
  if (receipt.status !== 'success' || !receipt.contractAddress) throw Error('Failed to deploy ' + name);
  console.log(name, receipt.contractAddress, 'gas', String(receipt.gasUsed));
  return getAddress(receipt.contractAddress);
};
const assetRegistry = await deploy('AssetRegistry', [account, wrapped, stable, parseUnits('100', 18), parseUnits('10000', 6)]);
const strategyRegistry = await deploy('StrategyRegistry', [account, zeroAddress]);
const factory = await deploy('VaultFactory', [assetRegistry, strategyRegistry, true]);
const manifest = JSON.stringify({mode:'local-fork',chainId,deploymentBlock:Number(await publicClient.getBlockNumber({cacheTime:0})),rpcUrl:url,factory,assetRegistry,strategyRegistry}, null, 2) + '\n';
await writeFile(new URL('../../deployments/local.json', import.meta.url), manifest);
