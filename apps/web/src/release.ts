import { defineChain, getAddress, isAddress, type Address, type Hash } from 'viem';
import testnetConfig from '../../../deployments/testnet.json';

export function releaseMode(configuration: string | undefined, development: boolean, host: string) {
  if (configuration==='local' && development && ['localhost','127.0.0.1'].includes(host)) return 'local';
  if (configuration==='testnet') return 'testnet';
  return 'production';
}

export const testnetChain=import.meta.env.VITE_PUBLIC_BETA === '1' ? null : defineChain({
  id:99801,name:'Kinetiq Elysium Testnet',nativeCurrency:{name:'Test HYPE',symbol:'HYPE',decimals:18},
  rpcUrls:{default:{http:[testnetConfig.rpcUrl]}},
  blockExplorers:{default:{name:'Kinetiq Testnet',url:testnetConfig.explorerUrl}},
});

export function approvedTestnetDeployment(value:unknown) {
  if (typeof value!=='object' || !value) return null;
  const record=value as Record<string,unknown>;
  const address=(key:string):Address=>{
    const text=record[key];
    if (typeof text!=='string' || !isAddress(text) || /^0x0{40}$/i.test(text)) throw Error('Invalid testnet address');
    return getAddress(text.toLowerCase());
  };
  const fingerprint=(key:string):Hash=>{
    const text=record[key];
    if (typeof text!=='string' || !/^0x[0-9a-f]{64}$/i.test(text)) throw Error('Invalid testnet code hash');
    return text.toLowerCase() as Hash;
  };
  if (record.chainId!==99801 || record.approved!==true || typeof record.deploymentBlock!=='number' ||
    !Number.isSafeInteger(record.deploymentBlock) || record.deploymentBlock<1) return null;
  return { mode:'testnet' as const,chainId:99801 as const,deploymentBlock:record.deploymentBlock,
    guardian:address('guardian'),factory:address('factory'),assetRegistry:address('assetRegistry'),strategyRegistry:address('strategyRegistry'),
    factoryHash:fingerprint('factoryHash'),assetRegistryHash:fingerprint('assetRegistryHash'),strategyRegistryHash:fingerprint('strategyRegistryHash'),
    factoryTx:fingerprint('factoryTx'),assetRegistryTx:fingerprint('assetRegistryTx'),strategyRegistryTx:fingerprint('strategyRegistryTx') };
}

export const testnetAssets=import.meta.env.VITE_PUBLIC_BETA === '1' ? [] :
  testnetConfig.assets.map(item=>({...item,address:getAddress(item.address.toLowerCase())}));
export const testnetDeployment=import.meta.env.VITE_PUBLIC_BETA === '1' ? null : approvedTestnetDeployment(testnetConfig.approvedDeployment);
