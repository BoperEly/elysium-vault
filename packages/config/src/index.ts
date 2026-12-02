import { defineChain, getAddress, isAddress, type Address } from 'viem';
import mainnetJson from '../../../deployments/mainnet.json';

export interface VaultAsset {
  symbol: string;
  address: Address;
  decimals: number;
}

export const mainnet = {
  ...mainnetJson,
  assets: mainnetJson.assets.map(asset => ({ ...asset, address: getAddress(asset.address.toLowerCase()) })),
};
export const developmentChainId = 31337;
export const loopbackRpc = 'http://127.0.0.1:8545';

export interface LocalDeployment {
  mode: 'local-fork';
  chainId: typeof developmentChainId;
  factory: Address;
  deploymentBlock: number;
  assetRegistry: Address;
  strategyRegistry: Address;
}

export function localDeployment(value: unknown): LocalDeployment {
  if (typeof value !== 'object' || value === null) throw new Error('Missing local deployment.');
  const data = value as Record<string, unknown>;
  const address = (key: string) => {
    const field = data[key];
    if (typeof field !== 'string' || !isAddress(field) || /^0x0{40}$/.test(field)) {
      throw new Error('Invalid local deployment address.');
    }
    return field;
  };
  if (data.mode !== 'local-fork' || data.chainId !== developmentChainId) throw new Error('Invalid local deployment chain.');
  const deploymentBlock = data.deploymentBlock;
  if (typeof deploymentBlock !== 'number' || !Number.isSafeInteger(deploymentBlock) || deploymentBlock < 1) throw Error('Invalid deployment block.');
  return { mode: 'local-fork', chainId: developmentChainId, deploymentBlock, factory: address('factory'),
    assetRegistry: address('assetRegistry'), strategyRegistry: address('strategyRegistry') };
}

export function publicElysiumChain(mainnetRpc = mainnet.rpcUrl) {
  return defineChain({
    id: mainnet.chainId,
    name: mainnet.name,
    nativeCurrency: mainnet.native,
    rpcUrls: { default: { http: [mainnetRpc] } },
    blockExplorers: { default: { name: 'Kinetiq', url: mainnet.explorerUrl } },
  });
}

export function appChain(local: boolean, mainnetRpc = mainnet.rpcUrl) {
  if (!local) return publicElysiumChain(mainnetRpc);
  return defineChain({
    id: developmentChainId,
    name: 'Elysium · Local fork',
    nativeCurrency: mainnet.native,
    rpcUrls: { default: { http: [loopbackRpc] } },
  });
}
