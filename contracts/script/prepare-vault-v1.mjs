import { readFile } from 'node:fs/promises';
import { createPublicClient, encodeAbiParameters, encodeDeployData, encodeFunctionData, erc20Abi, getAddress, getContractAddress,
  http, isAddress, keccak256, parseAbiParameters, toHex, zeroAddress } from 'viem';

const load = async path => JSON.parse(await readFile(new URL(path, import.meta.url)));
const manifest = await load('../../deployments/mainnet.json');
const dependencyEvidence = await load('../../deployments/kinlend-dependencies.json');
if (manifest.chainId !== 99901 || manifest.factory || manifest.depositsEnabled || manifest.strategiesEnabled) {
  throw Error('Expected the locked Mainnet manifest.');
}

const publicAddress = name => {
  const address = process.env[name];
  if (!address || !isAddress(address) || address.toLowerCase() === zeroAddress) throw Error(`Set ${name} to a public address.`);
  return getAddress(address);
};
const deployer = publicAddress('EROLEND_DEPLOYER');
const roles = ['EROLEND_GOVERNANCE', 'EROLEND_GUARDIAN', 'EROLEND_REVIEWER'].map(publicAddress);
const reportHash = process.env.EROLEND_REVIEW_REPORT_HASH;
if (new Set(roles).size !== 3 || !/^0x[\da-f]{64}$/i.test(reportHash ?? '') || BigInt(reportHash) === 0n) {
  throw Error('Use three distinct roles and the nonzero hash of the review record.');
}

const rpc = createPublicClient({ transport: http(manifest.rpcUrl, { timeout: 12_000, retryCount: 1 }) });
const [chain, block, gasPrice] = await Promise.all([rpc.getChainId(), rpc.getBlock(), rpc.getGasPrice()]);
if (chain !== 99901 || block.number === null || Math.abs(Date.now() / 1000 - Number(block.timestamp)) > 120) {
  throw Error('Mainnet chain or block freshness could not be verified.');
}
const canonicalMarket = dependencyEvidence.markets.find(market => market.symbol === 'WHYPE');
const implementationSlot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const beaconSlot = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const slotAddress = word => word && getAddress('0x'+word.slice(2).padStart(64,'0').slice(-40));
const runtimeHash = async address => {
  const code = await rpc.getCode({ address, blockNumber:block.number });
  if (!code || code === '0x') throw Error(`Missing code at ${address}.`);
  return keccak256(code);
};
const verifiedAssets = await Promise.all(manifest.assets.map(async token => {
  const address = getAddress(token.address);
  const pin = [canonicalMarket?.loan, canonicalMarket?.collateral].find(candidate => candidate?.address === address);
  if (!pin?.implementation) throw Error(`Missing reviewed implementation for ${token.symbol}.`);
  const at = { address, blockNumber: block.number };
  const [proxyRuntimeHash, decimals, implementation, beacon, implementationHash] = await Promise.all([
    runtimeHash(address), rpc.readContract({ ...at, abi: erc20Abi, functionName: 'decimals' }),
    rpc.getStorageAt({...at,slot:implementationSlot}).then(slotAddress),rpc.getStorageAt({...at,slot:beaconSlot}).then(slotAddress),
    runtimeHash(pin.implementation),
  ]);
  if (decimals!==token.decimals || proxyRuntimeHash!==pin.hash || implementationHash!==pin.implementationHash ||
    implementation!==(pin.beacon?zeroAddress:pin.implementation) || beacon!==(pin.beacon??zeroAddress)) {
    throw Error(`Asset dependencies changed for ${token.symbol}.`);
  }
  if (pin.beacon) {
    const [beaconHash, logic] = await Promise.all([runtimeHash(pin.beacon),rpc.readContract({address:pin.beacon,
      abi:[{type:'function',name:'implementation',stateMutability:'view',inputs:[],outputs:[{type:'address'}]}],
      functionName:'implementation',blockNumber:block.number})]);
    if (beaconHash!==pin.beaconHash || logic!==pin.implementation) throw Error(`Beacon changed for ${token.symbol}.`);
  }
  const dependencyHash = keccak256(encodeAbiParameters(parseAbiParameters('address,bytes32,address,bytes32,address,bytes32'),
    [address,proxyRuntimeHash,pin.implementation,implementationHash,pin.beacon??zeroAddress,pin.beaconHash??toHex(0,{size:32})]));
  return { symbol:token.symbol, address, decimals, proxyRuntimeHash, implementation:pin.implementation, implementationHash,
    beacon:pin.beacon??null, beaconHash:pin.beaconHash??null, dependencyHash };
}));
if (!block.hash || (await rpc.getBlock({blockNumber:block.number})).hash!==block.hash) throw Error('Asset observation block changed.');

const factory = await load('../../out/ErolendVaultFactoryV1.sol/ErolendVaultFactoryV1.json');
const vault = await load('../../out/ErolendVaultV1.sol/ErolendVaultV1.json');
const [stable,wrapped] = verifiedAssets;
if (stable.symbol!=='USDC'||wrapped.symbol!=='WHYPE') throw Error('Unexpected canonical assets.');
const factoryRuntimeTemplateHash = keccak256(factory.deployedBytecode.object);
const vaultRuntimeTemplateHash = keccak256(vault.deployedBytecode.object);
const limits = { usdcPerVault:250_000_000n, whypePerVault:4n*10n**18n, perAssetMultiplier:4n, exposureBps:2_000n, delaySeconds:172_800n };
const review = keccak256(encodeAbiParameters(parseAbiParameters(
  'uint256,address,address,address,address,address,address,uint256,uint256,uint256,uint256,uint256,bytes32,bytes32,bytes32,bytes32,bytes32'),
[99901n,deployer,...roles,stable.address,wrapped.address,...Object.values(limits),stable.dependencyHash,wrapped.dependencyHash,
  factoryRuntimeTemplateHash,vaultRuntimeTemplateHash,reportHash]));
const data = encodeDeployData({ abi: factory.abi, bytecode: factory.bytecode.object, args: [...roles, review] });
const encode = (functionName,...args) => encodeFunctionData({abi:factory.abi,functionName,args});
const calls = {
  scheduleActivation:{from:roles[0],data:encode('scheduleActivation',review)},
  activate:{from:roles[0],data:encode('activate',review)},
  pause:{from:roles[1],data:encode('pause')},
  createUsdcVault:{data:encode('createVault',stable.address)},
  createWhypeVault:{data:encode('createVault',wrapped.address)},
};
const ownerRecovery = {
  revokeAllocation:encodeFunctionData({abi:vault.abi,functionName:'revokeAllocation'}),
  withdrawIdleWrapped:encodeFunctionData({abi:vault.abi,functionName:'withdrawAll',args:[false]}),
  recoverForcedNative:encodeFunctionData({abi:vault.abi,functionName:'recoverNative'}),
};
const loopback = process.env.EROLEND_V1_ANVIL;
const sample = process.env.EROLEND_REVIEW_REHEARSAL === '1';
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
  const localBlock = await fork.getBlock();
  const sender = {address:deployer,balance:10n*10n**18n};
  const args = {account:deployer,data,stateOverride:[sender]};
  const [factoryCreation, runtime, nonce] = await Promise.all([
    fork.estimateGas(args),fork.call(args),fork.getTransactionCount({address:deployer}),
  ]);
  if (!runtime.data || runtime.data.length!==factory.deployedBytecode.object.length) throw Error('Unexpected constructor runtime.');
  const destination = getContractAddress({from:deployer,nonce:BigInt(nonce)});
  const storage = factory.storageLayout?.storage;
  const slot = label => {
    const field = storage?.find(item=>item.label===label);
    if (!field||field.offset!==0) throw Error('Compile with the Foundry storageLayout output.');
    return toHex(BigInt(field.slot),{size:32});
  };
  const slotState = (label,value) => ({slot:slot(label),value:toHex(value,{size:32})});
  const open = slotState('depositsOpen',1n);
  const mature = slotState('activationTime',localBlock.timestamp);
  const estimate = (call,stateDiff,from=call.from??account) => fork.estimateGas({
    account:from,to:destination,data:call.data,stateOverride:[
      {address:from,balance:10n*10n**18n},{address:destination,code:runtime.data,nonce:1,stateDiff},
    ],
  });
  const [scheduleActivation,activate,createUsdcVault,createWhypeVault,pause] = await Promise.all([
    estimate(calls.scheduleActivation,[]),estimate(calls.activate,[mature]),estimate(calls.createUsdcVault,[open]),
    estimate(calls.createWhypeVault,[open]),estimate(calls.pause,[open]),
  ]);
  const totalThroughFirstVaults = factoryCreation+scheduleActivation+activate+createUsdcVault+createWhypeVault;
  rehearsal = { forkBlock:14_825_990, factoryCreation, scheduleActivation, activate, createUsdcVault, createWhypeVault, pause,
    totalThroughFirstVaults, quotedCostWei:totalThroughFirstVaults*gasPrice, constructorRuntimeHash:keccak256(runtime.data) };
}

console.log(JSON.stringify({
  chainId: chain, quotedAtBlock: block.number, gasPriceWei: gasPrice, verifiedAssets,
  deployer, sample, reportHash, limits,
  roles: { governance: roles[0], guardian: roles[1], reviewer: roles[2] },
  reviewCommitment: review, depositsOpen: false, admittedStrategies: [], fee: 0,
  factoryRuntimeTemplateHash, vaultRuntimeTemplateHash,
  rehearsal, unsigned: { from:deployer, data, value:0, hash:keccak256(data) },
  postDeployment: { destination:'Use the verified factory receipt address',value:0,calls },
  ownerRecovery: { destination:'Use the verified owner vault address',value:0,calls:ownerRecovery },
}, (_, value) => typeof value === 'bigint' ? value.toString() : value, 2));
