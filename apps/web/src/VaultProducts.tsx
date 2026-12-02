import { mainnet } from '@elysium/config';
import { TokenIcon } from './AssetIcons';

export function VaultProducts({ showLink = false }: { showLink?: boolean }) {
  return <section className="vault-products" aria-label="Planned Mainnet vaults">
    <div className="section-heading"><div><h2>Planned Mainnet vaults</h2>
      <p>Each vault holds a single asset and binds withdrawals to its owner.</p></div>
      {showLink && <a className="text-button" href="#explore">Compare vaults</a>}
    </div>
    <ul className="vault-product-list">{mainnet.assets.map(asset => {
      const wrapsNative = asset.symbol === 'WHYPE';
      return <li key={asset.address}>
        <div className="asset-inline"><TokenIcon chainId={mainnet.chainId} address={asset.address}/><div>
          <h3>{wrapsNative ? 'HYPE Vault' : 'USDC Vault'}</h3>
          <span>{wrapsNative ? 'Native HYPE held as WHYPE' : 'USDC held directly'}</span>
        </div></div>
        <span className="planned-status">Planned · Deposits closed</span>
      </li>;
    })}</ul>
  </section>;
}
