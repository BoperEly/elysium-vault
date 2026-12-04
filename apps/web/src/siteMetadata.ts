export const website = 'https://erolend.xyz';
export const xProfile = 'https://x.com/ErolendXyz';
export const homeDescription = 'The open capital layer for Elysium. Explore read-only lending and borrowing market data and planned non-custodial vault strategies.';
export const publicPages: Record<string, [string, string]> = {
  '/': ['Erolend', homeDescription],
  '/earn': ['Earn', 'Explore planned Erolend vault strategies and verified lending market observations on Elysium.'],
  '/borrow': ['Borrow', 'Compare read-only borrowing markets, collateral requirements, and historical rates on Elysium.'],
  '/portfolio': ['Portfolio', 'View supported Elysium wallet balances and positions in verified Kinlend markets.'],
  '/markets': ['Markets', 'Explore observed liquidity, rates, and risk screening across Elysium markets.'],
  '/activity': ['Activity', 'View the availability of Erolend vault activity on Elysium.'],
  '/docs': ['Docs', 'Read Erolend documentation on product availability, market data, and risks.'],
};

export const slugFor = (value: string) => value.toLowerCase().replace(/\s+—\s+draft$/, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const formatTitle = (label: string) => label === 'Erolend' ? label : label + ' | Erolend';
