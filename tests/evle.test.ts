import { expect, test } from 'vitest';
import { canPrioritizeEvle, type EvleRelease } from '../packages/sdk/src/evle';

test('the EVLE cutover needs an approved live risk source and at least 1 USDC of actual borrowing headroom',()=>{
  const hash='0x0000000000000000000000000000000000000000000000000000000000000001' as const;
  const release:EvleRelease={address:'0x0000000000000000000000000000000000000001',runtimeHash:hash,blockNumber:1n,primaryRiskHash:hash};
  const state={supplyOpen:true,borrowingOpen:true,cash:100_000_000n,debt:0n,riskHash:hash,
    risk:[62n*10n**18n,0n,250_000_000n] as const};
  expect(canPrioritizeEvle(release,state)).toBe(true);
  expect(canPrioritizeEvle({...release,primaryRiskHash:undefined},state)).toBe(false);
  expect(canPrioritizeEvle(release,{...state,borrowingOpen:false})).toBe(false);
  expect(canPrioritizeEvle(release,{...state,risk:null})).toBe(false);
  expect(canPrioritizeEvle(release,{...state,cash:1_000_000n})).toBe(false);
  expect(canPrioritizeEvle(release,{...state,risk:[state.risk[0],0n,249_999_999n]})).toBe(false);
});
