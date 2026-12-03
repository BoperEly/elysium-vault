import { createPublicClient, http } from 'viem';
import { it,expect } from 'vitest';
import { collectVenue,discoveryPolicy,presentDiscovery,venues } from '../apps/api/src/discovery';

it.skipIf(process.env.ELYSIUM_DISCOVERY_LIVE!=='1')('quotes lending and borrowing rates from the verified model at one block',async()=>{
  const rpc=createPublicClient({transport:http(process.env.ELYSIUM_READ_RPC || 'https://rpc.elysium.kinetiq.xyz',{timeout:12000,retryCount:1})});
  expect(await rpc.getChainId()).toBe(99901);
  const head=await rpc.getBlock();
  expect(head.number).not.toBeNull();
  expect(head.hash).not.toBeNull();
  const rows=await collectVenue('Kinlend',rpc,{number:head.number!,hash:head.hash!,timestamp:head.timestamp},discoveryPolicy({}));
  const quoted=rows.filter(row=>typeof row.sampledBorrowAprBps==='number');
  expect(quoted.some(row=>row.sampledBorrowAprBps!>0)).toBe(true);
  for (const row of quoted) {
    expect(row.sampledSupplyAprBps).not.toBeNull();
    expect(row.marketFeeBps).toBeGreaterThanOrEqual(0);
    expect(row.marketFeeBps).toBeLessThanOrEqual(10_000);
    expect(row.block).toBe(String(head.number));
  }
},60_000);

it.skipIf(process.env.ELYSIUM_DISCOVERY_LIVE!=='1')('collects read-only authoritative evidence for each scheduled venue',async()=>{
  const rpc=createPublicClient({transport:http(process.env.ELYSIUM_READ_RPC || 'https://rpc.elysium.kinetiq.xyz',{timeout:12000,retryCount:1})});
  expect(await rpc.getChainId()).toBe(99901);
  const head=await rpc.getBlock();
  expect(head.number).not.toBeNull();
  expect(head.hash).not.toBeNull();
  for (const venue of venues) {
    const rows=await collectVenue(venue,rpc,{number:head.number!,hash:head.hash!,timestamp:head.timestamp},discoveryPolicy({}));
    expect(rows.length,venue).toBeGreaterThan(0);
    expect(rows.every(x=>x.venue===venue && x.block===String(head.number) && !x.independentPricing && !x.securityReviewed)).toBe(true);
    if (venue==='Kinlend') expect(rows.some(x=> x.supplied!==null && x.withdrawable!==null)).toBe(true);
    if (venue==='Uniswap V3') expect(rows[0].fill?.gasUnits).toBeTruthy();
    if (venue==='Synthra') expect(rows.some(x=>x.owner && x.activeLiquidity!==null)).toBe(true);
    if (venue==='Quotient') expect(rows[0].unavailableReason).toContain('Pool initialization verified');
    const view=presentDiscovery(rows,discoveryPolicy({}),Number(head.timestamp));
    console.log(JSON.stringify({venue,block:String(head.number),fromBlock:rows[0].fromBlock,blockHash:head.hash, timestamp:Number(head.timestamp),
      markets:view.opportunities.map(x=>({market:x.market,status:x.status,gasPriceWei:x.gasPriceWei,supplied:x.supplied,borrowed:x.borrowed,withdrawable:x.withdrawable,
        apr:x.sampledSupplyAprBps,swaps:x.swaps,volume:x.volume,liquidity:x.activeLiquidity,fill:x.fill,
        oracleReadable:x.oracleReadable,owner:x.owner,interest:x.accruedInterest,badDebt:x.realizedBadDebt}))}));
  }
  expect((await rpc.getBlock({blockNumber:head.number!})).hash).toBe(head.hash);
},120000);
