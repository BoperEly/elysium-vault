export type Verification = 'verified-bytecode' | 'discovered' | 'unavailable';

export interface Protocol {
  name: string;
  chainId: number;
  addresses: Record<string, string>;
  abiSource: string | null;
  bytecode: Verification;
  upgradeability: string;
  administrativePermissions: string;
  assets: string[];
  liquidity: string;
  withdrawal: string;
  oracle: string;
  securityReview: string;
  verifiedAt: { block: number; timestamp: string } | null;
  deployment: string;
  activation: 'disabled';
}
