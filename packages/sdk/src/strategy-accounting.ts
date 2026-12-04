import { erc20Abi, isAddressEqual, keccak256, parseAbi, parseAbiItem, parseEventLogs, zeroAddress,
  type Address, type Hex, type PublicClient } from 'viem';

const vaultAbi=parseAbi([
  'function activeAdapter() view returns(address)','function positionCost() view returns(uint256)',
  'function positionUnits() view returns(uint256)','function controls() view returns(address)',
  'function owner() view returns(address)','function asset() view returns(address)',
]);
const adapterAbi=parseAbi([
  'function asset() view returns(address)','function positionUnits(address) view returns(uint256)',
  'function value(address) view returns(uint256)','function availableLiquidity() view returns(uint256)',
  'function market() view returns(address)','function maxRedeem(address) view returns(uint256)',
  'function previewRedeem(uint256) view returns(uint256)',
]);
const created=parseAbiItem('event VaultCreated(address indexed owner,address indexed asset,address vault)');
const settled=parseAbiItem('event Settled(address indexed adapter,uint256 units,uint256 proceeds,uint256 cost)');
const min=(a:bigint,b:bigint)=>a<b?a:b;
type Pin={address:Address;runtimeHash:Hex};
type StrategyPin=Pin&({kind:'kinlend'}|{kind:'erc4626';market:Pin});

export function realizedStrategyPnl(settlements:readonly {proceeds:bigint;cost:bigint}[]) {
  return settlements.reduce((pnl,{proceeds,cost})=>pnl+proceeds-cost,0n);
}

export async function readStrategyAccounting(rpc:PublicClient, release:{
  factory:Pin;vault:Pin;owner:Address;asset:Address;creationTx:Hex;strategies:readonly StrategyPin[];
}) {
  const {factory,vault,asset,owner}=release;
  const [chain,block,creation]=await Promise.all([
    rpc.getChainId(),rpc.getBlock(),rpc.getTransactionReceipt({hash:release.creationTx}),
  ]);
  if (chain!==99901||!block.hash||Math.abs(Date.now()/1000-Number(block.timestamp))>120||
    creation.status!=='success'||creation.blockNumber>=block.number) throw Error('Strategy custody could not be verified.');
  const at={blockNumber:block.number};
  const validate=async (pin:Pin)=>{
    const code=await rpc.getCode({address:pin.address,...at});
    if (!code||code==='0x'||keccak256(code)!==pin.runtimeHash) throw Error('Strategy custody fingerprint changed.');
  };
  const [birth]=parseEventLogs({abi:[created],eventName:'VaultCreated',strict:true,
    logs:creation.logs.filter(log=>isAddressEqual(log.address,factory.address))}).filter(event=>
    isAddressEqual(event.args.vault,vault.address)&&isAddressEqual(event.args.asset,asset)&&isAddressEqual(event.args.owner,owner));
  if (!birth||(await rpc.getBlock({blockNumber:creation.blockNumber})).hash!==creation.blockHash) {
    throw Error('Vault creation receipt does not match this position.');
  }
  const read={address:vault.address,abi:vaultAbi,...at};
  const [vaultOwner,vaultAsset,controls,adapter,cost,units,idle]=await Promise.all([
    rpc.readContract({...read,functionName:'owner'}),rpc.readContract({...read,functionName:'asset'}),
    rpc.readContract({...read,functionName:'controls'}),rpc.readContract({...read,functionName:'activeAdapter'}),
    rpc.readContract({...read,functionName:'positionCost'}),rpc.readContract({...read,functionName:'positionUnits'}),
    rpc.readContract({address:asset,abi:erc20Abi,functionName:'balanceOf',args:[vault.address],...at}),
    validate(factory),validate(vault),
  ]);
  if (!isAddressEqual(vaultOwner,owner)||!isAddressEqual(vaultAsset,asset)||!isAddressEqual(controls,factory.address)) {
    throw Error('Strategy vault ownership or asset changed.');
  }
  let realized:bigint|null=null;
  try {
    const logs=await rpc.getLogs({address:vault.address,event:settled,strict:true,fromBlock:creation.blockNumber,toBlock:block.number});
    realized=realizedStrategyPnl(logs.map(log=>log.args));
  } catch {
    // A partial range must never be presented as lifetime earnings.
    if (block.number-creation.blockNumber<40_000n) {
      try {
        const logs=[];
        for (let fromBlock=creation.blockNumber;fromBlock<=block.number;fromBlock+=2_000n) {
          logs.push(...await rpc.getLogs({address:vault.address,event:settled,strict:true,fromBlock,toBlock:min(fromBlock+1_999n,block.number)}));
        }
        realized=realizedStrategyPnl(logs.map(log=>log.args));
      } catch { realized=null; }
    }
  }
  let positionValue:bigint|null=adapter===zeroAddress?0n:null;
  let settlementLiquidity:bigint|null=adapter===zeroAddress?0n:null;
  const pin=release.strategies.find(item=>isAddressEqual(item.address,adapter));
  if (pin) {
    await validate(pin);
    const where={address:pin.address,abi:adapterAbi,...at};
    const [underlying,tracked]=await Promise.all([rpc.readContract({...where,functionName:'asset'}),
      rpc.readContract({...where,functionName:'positionUnits',args:[vault.address]})]);
    if (!isAddressEqual(underlying,asset)||tracked!==units) throw Error('Adapter balance does not match the vault position.');
    positionValue=await rpc.readContract({...where,functionName:'value',args:[vault.address]}).catch(()=>null);
    if (pin.kind==='kinlend') {
      const liquidity=await rpc.readContract({...where,functionName:'availableLiquidity'}).catch(()=>null);
      if (liquidity!==null&&positionValue!==null) settlementLiquidity=min(positionValue,liquidity);
    } else {
      await validate(pin.market);
      const market=await rpc.readContract({...where,functionName:'market'});
      if (!isAddressEqual(market,pin.market.address)) throw Error('Strategy market changed.');
      const redeemable=await rpc.readContract({...where,address:market,functionName:'maxRedeem',args:[pin.address]}).catch(()=>null);
      if (redeemable!==null) {
        const shares=min(units,redeemable);
        settlementLiquidity=shares===0n?0n:await rpc.readContract({...where,address:market,functionName:'previewRedeem',args:[shares]}).catch(()=>null);
      }
    }
  }
  if ((await rpc.getBlock(at)).hash!==block.hash) throw Error('Strategy quote block changed.');
  return {blockNumber:block.number,observedAt:block.timestamp,adapter,idleWithdrawalAssets:idle,
    allocationCost:cost,allocationUnits:units,positionValue,settlementLiquidity,realizedPnlBeforeGas:realized};
}
