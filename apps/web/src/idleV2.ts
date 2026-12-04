import { erc20Abi, getAddress, isAddress, isAddressEqual, keccak256, parseAbi, zeroAddress,
  type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { mainnet } from '@elysium/config';
import { verifyKinlendToken } from '../../../packages/sdk/src/kinlend-execution';
import evidence from '../../../deployments/kinlend-dependencies.json';

export const idleAdmin=getAddress('0x45162dabf8cee402dc3d188feee048ceff54106e');
export const devIdleRelease=import.meta.env.DEV&&import.meta.env.VITE_IDLE_V2_ADMIN==='1'&&window.location.hostname==='127.0.0.1';
export const factoryAbi=parseAbi([
  'function VERSION() view returns (uint256)','function administrator() view returns (address)',
  'function depositsOpen() view returns (bool)','function createVault(address) returns (address)',
  'function vaultOf(address,address) view returns (address)','event VaultCreated(address indexed owner,address indexed asset,address vault)',
]);
export const idleVaultAbi=parseAbi([
  'function owner() view returns (address)','function asset() view returns (address)','function controls() view returns (address)',
  'function deposit(uint256)','function depositNative() payable','function withdraw(uint256,bool)',
  'event Deposited(uint256 assets)','event Withdrawn(uint256 assets,bool nativeHype)',
]);
const fingerprint=(value:unknown):value is Hex=>typeof value==='string'&&/^0x[0-9a-f]{64}$/i.test(value);
function configuredRelease(raw:string|undefined) {
  if (!raw) return undefined;
  const {address,runtimeHash,blockNumber,deploymentTx,activationTx}=JSON.parse(raw);
  if (!isAddress(address)||address===zeroAddress||!fingerprint(runtimeHash)||!fingerprint(deploymentTx)||!fingerprint(activationTx)||
    !/^\d+$/.test(blockNumber)||BigInt(blockNumber)<=0n) throw Error('Invalid Idle Vault V2 release.');
  return {address:getAddress(address),runtimeHash,blockNumber:BigInt(blockNumber),deploymentTx,activationTx};
}
export const idleRelease=configuredRelease(import.meta.env.VITE_IDLE_V2_RELEASE);

export async function checkIdleWallet(wallet:WalletClient, account:Address) {
  const [chainId,[active]]=await Promise.all([wallet.getChainId(),wallet.getAddresses()]);
  if (chainId!==99901||wallet.chain?.id!==99901||!active||!isAddressEqual(active,account)||
    (wallet.account&&!isAddressEqual(wallet.account.address,account))) throw Error('Select the reviewed account on Elysium Mainnet.');
}

export async function readIdleV2(rpc:PublicClient, account:Address, asset:typeof mainnet.assets[number]) {
  const release=idleRelease;
  if (!release) throw Error('Idle Vault V2 is awaiting publication.');
  const [chain,block]=await Promise.all([rpc.getChainId(),rpc.getBlock()]);
  if (chain!==99901||!block.hash||block.number<release.blockNumber||Math.abs(Date.now()/1000-Number(block.timestamp))>90) {
    throw Error('Elysium Mainnet could not be verified.');
  }
  const at={blockNumber:block.number};
  const where={address:release.address,abi:factoryAbi,...at};
  const canonical=evidence.markets.find(market=>market.symbol==='WHYPE');
  const pin=canonical&&[canonical.loan,canonical.collateral].find(candidate=>isAddressEqual(candidate.address as Address,asset.address));
  if (!pin) throw Error('Asset dependency not verified.');
  const [code,open,vault,version,admin]=await Promise.all([
    rpc.getCode({address:release.address,...at}),rpc.readContract({...where,functionName:'depositsOpen'}),
    rpc.readContract({...where,functionName:'vaultOf',args:[account,asset.address]}),
    rpc.readContract({...where,functionName:'VERSION'}),rpc.readContract({...where,functionName:'administrator'}),
    verifyKinlendToken(rpc,block.number,pin),
  ]);
  if (!code||keccak256(code)!==release.runtimeHash||version!==2n||!isAddressEqual(admin,idleAdmin)) throw Error('Vault factory identity changed.');
  if (vault===zeroAddress) return {open,vault,idle:0n,allowance:0n,blockNumber:block.number};
  const position={address:vault,abi:idleVaultAbi,...at};
  const token={address:asset.address,abi:erc20Abi,...at};
  const [owner,underlying,factory,idle,allowance]=await Promise.all([
    rpc.readContract({...position,functionName:'owner'}),rpc.readContract({...position,functionName:'asset'}),
    rpc.readContract({...position,functionName:'controls'}),rpc.readContract({...token,functionName:'balanceOf',args:[vault]}),
    rpc.readContract({...token,functionName:'allowance',args:[account,vault]}),
  ]);
  if (!isAddressEqual(owner,account)||!isAddressEqual(underlying,asset.address)||!isAddressEqual(factory,release.address)) {
    throw Error('Vault ownership or asset could not be verified.');
  }
  return {open,vault,idle,allowance,blockNumber:block.number};
}
