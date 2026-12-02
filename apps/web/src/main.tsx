import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createConfig, http, WagmiProvider } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { appChain, publicElysiumChain } from '@elysium/config';
import { App, mode } from './App';
import { testnetChain } from './release';
import './style.css';

const publicChain = publicElysiumChain(import.meta.env.VITE_ELYSIUM_RPC || undefined);
const activeChain = mode==='testnet' && testnetChain ? testnetChain :
  import.meta.env.DEV && mode==='local' ? appChain(true) : publicChain;
const config = createConfig({
  chains: [activeChain],
  connectors: mode==='beta' ? [] : [injected({ shimDisconnect: true })],
  multiInjectedProviderDiscovery: mode!=='beta',
  transports: { [activeChain.id]: http(activeChain.rpcUrls.default.http[0]) },
});
const query = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
if (import.meta.env.VITE_BRAND_NAME) document.title = import.meta.env.VITE_BRAND_NAME;
createRoot(document.getElementById('root')!).render(
  <StrictMode><WagmiProvider config={config} reconnectOnMount={mode!=='beta'}>
    <QueryClientProvider client={query}><App /></QueryClientProvider>
  </WagmiProvider></StrictMode>,
);
