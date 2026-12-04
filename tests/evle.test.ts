import { expect, test } from 'vitest';
import { zeroHash } from 'viem';
import { hasApprovedEvleRisk, type EvleRelease } from '../packages/sdk/src/evle';

test('a visible EVLE deployment does not authorize a risk source',()=>{
  const hash='0x0000000000000000000000000000000000000000000000000000000000000001' as const;
  const release:EvleRelease={address:'0x0000000000000000000000000000000000000001',runtimeHash:hash,blockNumber:1n};
  expect(hasApprovedEvleRisk(release,hash)).toBe(false);
  expect(hasApprovedEvleRisk({...release,primaryRiskHash:hash},zeroHash)).toBe(false);
  expect(hasApprovedEvleRisk({...release,primaryRiskHash:hash},hash)).toBe(true);
});
