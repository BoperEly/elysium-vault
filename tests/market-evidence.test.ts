import { expect,it } from 'vitest';
import { atomicValue, formatObservationAge, sourceLink } from '../apps/web/src/marketEvidence';
import { marketAssetsFor, tokenMetadata } from '../apps/web/src/AssetIcons';

it('distinguishes verified zero, missing amounts and future observations',()=>{
  expect(atomicValue('0')).toBe(true);
  expect(atomicValue(null)).toBe(false);
  expect(atomicValue('')).toBe(false);
  expect(atomicValue('1e6')).toBe(false);
  expect(formatObservationAge(100,100)).toBe('<1 min ago');
  expect(formatObservationAge(101,100)).toBe('Future timestamp');
  expect(sourceLink('javascript:void(0)')).toBeUndefined();
});

it('matches token art by chain and contract and validates the lending core before attribution',()=>{
  const usdc='0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65';
  expect(tokenMetadata(99801,usdc)).toBeUndefined();
  expect(tokenMetadata(99901,usdc)?.logo?.path).toBe('/assets/tokens/usdc.png');
  const row={chainId:99901 as const,venue:'Kinlend',tokenBalances:null,
    id:'Kinlend/0x116ec678199c1f2363801510f46e735bebc50567f8eff116d2ac9f41187cd98f',
    contract:'0x8410eD2fCec62F4B314B15697F9c5e5524763A10'};
  expect(marketAssetsFor(row).map(token=>token.symbol)).toEqual(['WHYPE','USDC']);
  expect(marketAssetsFor({...row,contract:usdc})).toEqual([]);
});
