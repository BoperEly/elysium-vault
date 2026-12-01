export type Verification = 'verified-bytecode' | 'discovered' | 'unavailable';

export interface Protocol {
  name: string;
  chainId: number;
  addresses: Partial<Record<string, string>>;
  runtime?: Partial<Record<string, { bytes: number; keccak256: string }>>;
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
