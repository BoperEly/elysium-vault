import { expect,it } from 'vitest';
import { classifyOpportunity,defaultDiscoveryPolicy,type Opportunity } from '../packages/shared/src/discovery';
import { discoveryPolicy,presentDiscovery,scheduledVenue,venues } from '../apps/api/src/discovery';
import { handle } from '../apps/api/src/index';
import { approvedTestnetDeployment,releaseMode } from '../apps/web/src/release';

const item:Opportunity={
  id:'research/market',venue:'Kinlend',market:'WHYPE/USDC',kind:'lending',chainId:99901,block:'20',blockHash:'hash',
  timestamp:5000,fromBlock:'10',contract:'address',source:'source',supplied:'5000000000',borrowed:'100000000',
  withdrawable:'4000000000',utilizationBps:200,tokenBalances:null,activeLiquidity:null,swaps:null,volume:null,fill:null,
  sampledSupplyAprBps:500,accruedInterest:'9',realizedBadDebt:'0',oracleReadable:true,marketOraclePrice:'12345',
  independentPricing:true,securityReviewed:true,owner:'owner',liquidationRisk:'Example',gasPriceWei:null,unavailableReason:null,
};
const policy={...defaultDiscoveryPolicy,executionCost:100000n};
const status=(patch:Partial<Opportunity>)=>classifyOpportunity({...item,...patch},policy,5001).status;

it('classifies all outcomes and keeps every production flag disabled',()=>{
  expect(status({})).toBe('Eligible for further review');
  expect(status({withdrawable:'100'})).toBe('Insufficient liquidity');
  expect(status({utilizationBps:9000})).toBe('Insufficient liquidity');
  expect(status({independentPricing:false})).toBe('Unsafe pricing');
  expect(status({securityReviewed:false})).toBe('Unverified security');
  expect(status({sampledSupplyAprBps:1})).toBe('Negative expected net return');
  expect(status({withdrawable:null})).toBe('Unavailable');
  expect(status({timestamp:3800})).toBe('Unavailable');
  expect(status({kind:'liquidity',fill:{input:'100000000',output:'1',slippageBps:80,gasUnits:null}})).toBe('Insufficient liquidity');
  expect(classifyOpportunity(item,policy,5001).productionEnabled).toBe(false);
});

it('bounds config and rotates over each verified venue',()=>{
  expect(discoveryPolicy({DISCOVERY_ALLOCATION_USDC:'30'}).allocation).toBe(30_000_000n);
  for (const value of ['-1','0','200000000000','1e5','x']) {
    expect(()=>discoveryPolicy({DISCOVERY_ALLOCATION_USDC:value})).toThrow();
  }
  expect(new Set(venues.map((_,i)=>scheduledVenue(i*60000))).size).toBe(venues.length);
  expect(presentDiscovery([item],policy,5001).opportunities[0].productionEnabled).toBe(false);
});

it('sizes the withdrawal buffer and withholds net for stale or unpriced evidence',()=>{
  const smaller = classifyOpportunity(item,{...policy,allocation:25_000_000n},5001);
  expect(smaller.requiredWithdrawalUSDC).toBe('50000000');
  expect(smaller.expectedNetUSDC).toBe('2739');
  const larger = classifyOpportunity(item,{...policy,allocation:2_001_000_000n},5001);
  expect(larger.status).toBe('Insufficient liquidity');
  expect(classifyOpportunity(item,policy,10000).expectedNetUSDC).toBeNull();
  const dex = classifyOpportunity({...item,kind:'liquidity',fill:{input:'100000000',output:'1',slippageBps:1,gasUnits:'150000'}},
    {...policy,allocation:25_000_000n},5001);
  expect(dex.reasons).toContain('There is no quote for this allocation size.');
  expect(dex.expectedNetUSDC).toBeNull();
});

it('keeps the public build and unapproved manifests out of signing paths',()=>{
  expect(releaseMode(undefined,false,'elysium.pages.dev')).toBe('beta');
  expect(releaseMode('local',false,'localhost')).toBe('beta');
  expect(releaseMode('local',true,'elysium.pages.dev')).toBe('beta');
  expect(releaseMode('local',true,'127.0.0.1')).toBe('local');
  expect(releaseMode('testnet',false,'testnet.pages.dev')).toBe('testnet');
  expect(approvedTestnetDeployment({chainId:99901,approved:true,deploymentBlock:123})).toBeNull();
  expect(approvedTestnetDeployment({chainId:99801,approved:false,deploymentBlock:123})).toBeNull();
  expect(()=>approvedTestnetDeployment({chainId:99801,approved:true,deploymentBlock:123})).toThrow();
});

it('requires an entire 1 USDC of stressed direct exit depth without enabling execution',()=>{
  const row={...item,supplied:'10000000',borrowed:'0',withdrawable:'10000000'};
  const screen=(patch:Partial<Opportunity>={})=>presentDiscovery([{...row,...patch}],policy,5001).opportunities[0].directLending;
  expect(screen()).toMatchObject({stressUtilizationBps:9000,positionMicroUSDC:'1000000',stressedExitMicroUSDC:'1000000',
    status:'Execution review required',productionEnabled:false});
  expect(screen({withdrawable:'9999999'})).toMatchObject({stressedExitMicroUSDC:'999999',status:'Insufficient stressed exit'});
  expect(screen({independentPricing:false})?.borrowStatus).toBe('Qualified pricing required');
  expect(screen({timestamp:1})).toMatchObject({status:'Unavailable',stressedExitMicroUSDC:null});
  expect(screen({withdrawable:null})?.status).toBe('Unavailable');
});

it('serves honest unavailable coverage and restricts historical queries',async()=>{
  const response=await handle(new Request('https://api.invalid/discovery'),{});
  expect(response.status).toBe(200);
  const payload=await response.json();
  expect(payload.opportunities).toEqual([]);
  expect(payload.venues.map((item:{status:string})=>item.status)).toEqual(venues.map(()=>'Unavailable'));
  expect((await handle(new Request('https://api.invalid/discovery/history?venue=bad'),{})).status).toBe(400);
});
