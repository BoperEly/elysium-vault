import { formatUnits } from 'viem';
import evidence from '../../../deployments/kinlend-evidence.json';
import { Status } from './Ui';

const symbols = new Set(['WHYPE', 'kHYPE', 'KNTQ']);
const amount = (value: string) => formatUnits(BigInt(value), 6) + ' USDC';
const percent = (bps: string | null) => bps === null ? 'Unavailable' : formatUnits(BigInt(bps), 2) + '%';

export function LendingMarkets() {
  return <section className="panel lending-market" aria-labelledby="kinlend-title">
    <header className="panel-title"><div><h2 id="kinlend-title">Kinlend USDC markets</h2>
      <p>Read-only snapshot at Elysium block {evidence.block} · {new Date(evidence.timestamp).toISOString()}</p></div>
      <Status tone="warn">Allocation disabled</Status></header>
    <p>Market cash is a snapshot bound. Borrower activity and competing withdrawals can change what is redeemable.</p>
    <div className="table-frame" role="region" aria-label="Verified Kinlend snapshot" tabIndex={0}><table>
      <thead><tr><th>Collateral</th><th>Supplied</th><th>Borrowed</th><th>Cash bound</th><th>Utilization</th><th>Indicative supply APR</th></tr></thead>
      <tbody>{evidence.markets.filter(m => m.canonicalUSDC && symbols.has(m.symbol ?? '')).map(m => <tr key={m.id}>
        <th scope="row">{m.symbol}<br /><code title={m.id}>{m.id.slice(0,12)}…</code></th>
        <td>{amount(m.state.totalSupplyAssets)}</td><td>{amount(m.state.totalBorrowAssets)}</td>
        <td>{m.cashBoundAssets === null ? 'Unavailable' : amount(m.cashBoundAssets)}</td>
        <td>{percent(m.utilizationBps)}</td><td>{percent(m.currentSimpleSupplyAprBps)}</td>
      </tr>)}</tbody>
    </table></div>
    <p>APR annualizes the sampled borrow rate net of the market’s protocol fee, before gas and losses. Your vault has no position in these markets.</p>
    <p>Independent collateral pricing, liquidation resilience, and deployment-specific security review remain outstanding.</p>
  </section>;
}
