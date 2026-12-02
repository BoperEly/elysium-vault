import { getAddress, keccak256, parseAbi, zeroAddress, type Hex, type PublicClient } from 'viem';

const implementationSlot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const beaconSlot = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const abi = parseAbi(['function implementation() view returns (address)','function decimals() view returns (uint8)']);

interface TestnetAsset {
  symbol: string;
  address: string;
  decimals: number;
  runtimeHash: string;
  proxy: { implementation: string; implementationHash: string; beacon?: string; beaconHash?: string };
}

export async function verifyTestnetAsset(
  rpc: Pick<PublicClient,'getCode'|'getStorageAt'|'readContract'>,
  asset: TestnetAsset,
  blockNumber: bigint,
) {
  const address = getAddress(asset.address.toLowerCase());
  const assertCode = async (target:string, expected:string) => {
    const code = await rpc.getCode({address:getAddress(target.toLowerCase()),blockNumber});
    if (!code || keccak256(code)!==expected) throw Error('Testnet '+asset.symbol+' runtime fingerprint mismatch.');
  };
  const addressAt = async (slot:Hex) => {
    const data = await rpc.getStorageAt({address,slot,blockNumber});
    return data && BigInt(data)!==0n ? getAddress('0x'+data.slice(-40)) : zeroAddress;
  };
  const { proxy } = asset;
  const [decimals,beacon,implementation] = await Promise.all([
    rpc.readContract({address,abi,functionName:'decimals',blockNumber}),
    addressAt(beaconSlot),
    addressAt(implementationSlot),
    assertCode(address,asset.runtimeHash),
    assertCode(proxy.implementation,proxy.implementationHash),
  ]);
  if (decimals!==asset.decimals) throw Error('Testnet '+asset.symbol+' decimals mismatch.');
  const expectedImplementation = getAddress(proxy.implementation.toLowerCase());
  if (proxy.beacon && proxy.beaconHash) {
    if (beacon!==getAddress(proxy.beacon.toLowerCase()) || implementation!==zeroAddress) {
      throw Error('Testnet '+asset.symbol+' beacon wiring changed.');
    }
    await assertCode(beacon,proxy.beaconHash);
    if (await rpc.readContract({address:beacon,abi,functionName:'implementation',blockNumber})!==expectedImplementation) {
      throw Error('Testnet '+asset.symbol+' beacon implementation changed.');
    }
  } else if (implementation!==expectedImplementation || beacon!==zeroAddress) {
    throw Error('Testnet '+asset.symbol+' implementation wiring changed.');
  }
}
