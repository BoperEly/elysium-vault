import { readFile } from 'node:fs/promises';
import { createPublicClient, encodeAbiParameters, erc20Abi, getAddress, http, keccak256, parseAbi, parseAbiParameters, zeroAddress } from 'viem';

const evidence = JSON.parse(await readFile(new URL('../../deployments/kinlend-evidence.json', import.meta.url)));
const assets = JSON.parse(await readFile(new URL('../../apps/web/src/verified-assets.json', import.meta.url)));
const clients = ['https://rpc.elysium.kinetiq.xyz', 'https://elysium.drpc.org']
  .map(url => createPublicClient({ transport: http(url, { timeout: 12_000, retryCount: 1 }) }));
const implementationSlot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const beaconSlot = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const core = getAddress(evidence.core.address);
const abi = parseAbi([
  'function idToMarketParams(bytes32) view returns(address,address,address,address,uint256)',
  'function isIrmEnabled(address) view returns(bool)',
  'function isLltvEnabled(uint256) view returns(bool)',
  'function implementation() view returns(address)',
  'function WINDOW() view returns(uint32)',
  'function POOL_1() view returns(address)',
  'function POOL_2() view returns(address)',
  'function HUB() view returns(address)',
  'function ASSET() view returns(address)',
  'function MAX_AGE() view returns(uint256)',
  'function OWNER() view returns(address)',
  'function pusher() view returns(address)',
]);
const termsAbi = parseAbiParameters('address,address,address,address,uint256');
const [first, second] = await Promise.all(clients.map(client => client.getBlock()));
const blockNumber = (first.number < second.number ? first.number : second.number) - 5n;
const at = { blockNumber };
const fromSlot = value => getAddress('0x' + (value ?? '0x').slice(2).padStart(64, '0').slice(-40));

async function verify(rpc) {
  const [chain, header] = await Promise.all([rpc.getChainId(), rpc.getBlock(at)]);
  if (chain !== 99901 || !header.hash || Math.abs(Date.now() / 1000 - Number(header.timestamp)) > 120) throw Error('Invalid chain or stale block.');
  const call = (address, functionName) => rpc.readContract({address, abi, functionName, ...at});
  const hashAt = async address => {
    const code = await rpc.getCode({ address, ...at });
    if (!code || code === '0x') throw Error(`Missing code for ${address}`);
    return keccak256(code);
  };
  const oracleDetails = async (address, market) => {
    if (market.oracle.windowSeconds) {
      const [windowSeconds, pool1, pool2] = await Promise.all(['WINDOW','POOL_1','POOL_2'].map(name=>call(address,name)));
      if (Number(windowSeconds)!==Number(market.oracle.windowSeconds) || pool1!==market.oracle.pool1 || pool2!==market.oracle.pool2) {
        throw Error(`TWAP configuration changed for ${market.symbol}`);
      }
      const pools=await Promise.all([pool1,pool2].filter(pool=>pool!==zeroAddress).map(async pool=>({address:pool,...await pins(pool)})));
      return {windowSeconds,pools};
    }
    const [hub,asset,maxAge]=await Promise.all(['HUB','ASSET','MAX_AGE'].map(name=>call(address,name)));
    if (asset!==market.params.collateralToken || BigInt(maxAge)<=0n) throw Error(`Unexpected push feed for ${market.symbol}`);
    const [hubPin,owner,pusher]=await Promise.all([pins(hub),call(hub,'OWNER'),call(hub,'pusher')]);
    return {hub:{address:hub,...hubPin,owner,pusher},asset,maxAge:String(maxAge)};
  };
  const pins = async address => {
    const [hash, beaconWord, implementationWord] = await Promise.all([
      hashAt(address), rpc.getStorageAt({ address, slot: beaconSlot, ...at }), rpc.getStorageAt({ address, slot: implementationSlot, ...at }),
    ]);
    const beacon = fromSlot(beaconWord);
    const implementation = fromSlot(implementationWord);
    if (beacon !== zeroAddress && implementation !== zeroAddress) throw Error(`Ambiguous implementation for ${address}`);
    if (beacon !== zeroAddress) {
      const logic = await rpc.readContract({ address: beacon, abi, functionName: 'implementation', ...at });
      return { hash, beacon, beaconHash: await hashAt(beacon), implementation: logic, implementationHash: await hashAt(logic) };
    }
    if (implementation !== zeroAddress) return { hash, implementation, implementationHash: await hashAt(implementation) };
    return { hash };
  };
  const addressBook = new Map(assets.tokens.map(asset => [asset.address.toLowerCase(), asset.decimals]));
  const tokenCache = new Map();
  const token = address => {
    if (!tokenCache.has(address)) tokenCache.set(address, (async () => {
      const [deps, decimals] = await Promise.all([
        pins(address), rpc.readContract({ address, abi: erc20Abi, functionName: 'decimals', ...at }),
      ]);
      if (decimals !== addressBook.get(address.toLowerCase())) throw Error(`Unexpected denomination for ${address}`);
      return { address, decimals, ...deps };
    })());
    return tokenCache.get(address);
  };
  const corePin = await pins(core);
  const irmAddress = getAddress(evidence.core.irm.address);
  const irm = await pins(irmAddress);
  if (corePin.hash !== evidence.core.hash || irm.hash !== evidence.core.irm.hash || corePin.implementation || irm.implementation ||
    !await rpc.readContract({ address: core, abi, functionName: 'isIrmEnabled', args: [irmAddress], ...at })) throw Error('Core or IRM changed.');
  const markets = [];
  for (const market of evidence.markets) {
    const terms = await rpc.readContract({ address: core, abi, functionName: 'idToMarketParams', args: [market.id], ...at });
    const [loanToken, collateralToken, oracle, interestModel, lltv] = terms;
    if (keccak256(encodeAbiParameters(termsAbi, terms)) !== market.id || interestModel !== irmAddress) throw Error(`Market terms changed for ${market.symbol}`);
    const [loan, collateral, oraclePin, enabled, oracleConfiguration] = await Promise.all([
      token(loanToken), token(collateralToken), pins(oracle), rpc.readContract({ address: core, abi, functionName: 'isLltvEnabled', args: [lltv], ...at }),
      oracleDetails(oracle,market),
    ]);
    if (!enabled || oraclePin.hash !== market.oracle.hash) throw Error(`Market dependencies changed for ${market.symbol}`);
    markets.push({ id: market.id, symbol: market.symbol, loan, collateral, oracle: { address: oracle, ...oraclePin, ...oracleConfiguration } });
  }
  if ((await rpc.getBlock(at)).hash!==header.hash) throw Error('Dependency observation block changed.');
  return { chain, block: String(blockNumber), hash: header.hash, timestamp: new Date(Number(header.timestamp)*1000).toISOString(), core: corePin, irm, markets };
}

const [primary, independent] = await Promise.all(clients.map(verify));
if (JSON.stringify(primary) !== JSON.stringify(independent)) throw Error('Independent RPC responses disagree.');
console.log(JSON.stringify(primary, null, 2));
