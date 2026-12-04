import { isAddressEqual, parseUnits, zeroAddress, type Address, type PublicClient } from 'viem';
import type { VaultAsset } from '@elysium/config';
import { assetRegistryAbi, personalVaultAbi, vaultFactoryAbi } from './generated/abi';

export { assetRegistryAbi, personalVaultAbi, vaultFactoryAbi };
export { checkKinlendDraft, kinlend, kinlendActions, kinlendMarkets, kinlendUsesFullPosition, prepareKinlend, readKinlendPosition, type KinlendAction } from './kinlend';
export { confirmKinlendMainnet, getKinlendRelease, hasKinlendMainnetRelease, kinlendOperations, prepareKinlendMainnet,
  readKinlendExecutionLimit, sendKinlendMainnet, type KinlendOperation } from './kinlend-execution';
export { assessKinlendIndependentPrice } from './kinlend-pricing';
export { readStrategyAccounting } from './strategy-accounting';

export async function readVault(rpc: PublicClient, factory: Address, owner: Address, asset: VaultAsset) {
  const blockNumber = await rpc.getBlockNumber({ cacheTime: 0 });
  const address = await rpc.readContract({ address: factory, abi: vaultFactoryAbi, functionName: 'vaultOf',
    args: [owner, asset.address], blockNumber });
  if (address === zeroAddress) return null;
  const args = { address, abi: personalVaultAbi, blockNumber };
  const [vaultOwner, vaultAsset, deposited, withdrawn, idle, available, realized, position, executor, feeAccrued, activeAdapter] =
    await Promise.all([
      rpc.readContract({ ...args, functionName: 'owner' }),
      rpc.readContract({ ...args, functionName: 'asset' }),
      rpc.readContract({ ...args, functionName: 'deposited' }),
      rpc.readContract({ ...args, functionName: 'withdrawn' }),
      rpc.readContract({ ...args, functionName: 'idleAssets' }),
      rpc.readContract({ ...args, functionName: 'availableIdleAssets' }),
      rpc.readContract({ ...args, functionName: 'realizedPnl' }),
      rpc.readContract({ ...args, functionName: 'position' }),
      rpc.readContract({ ...args, functionName: 'executor' }),
      rpc.readContract({ ...args, functionName: 'feeAccrued' }),
      rpc.readContract({ ...args, functionName: 'activeAdapter' }),
    ]);
  if (!isAddressEqual(vaultOwner, owner) || !isAddressEqual(vaultAsset, asset.address)) throw new Error('Vault identity mismatch.');
  return { address, deposited, withdrawn, idle, available, realized, position, executor, feeAccrued, activeAdapter, blockNumber };
}

export function parseAmount(input: string, decimals: number) {
  const value = input.trim();
  if (!/^\d+(\.\d+)?$/.test(value) || (value.split('.')[1]?.length ?? 0) > decimals) {
    throw new Error('Enter a positive amount with valid token precision.');
  }
  const amount = parseUnits(value, decimals);
  if (amount <= 0n) throw new Error('Enter an amount greater than zero.');
  return amount;
}
