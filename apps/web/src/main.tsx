import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createConfig, http, WagmiProvider } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { appChain } from '@elysium/config';
import { App, localMode } from './App';
import './style.css';

const localChain = appChain(true);
const publicChain = appChain(false, import.meta.env.VITE_ELYSIUM_RPC);
const config = createConfig({
  chains: [publicChain, localChain],
  connectors: [injected({ shimDisconnect: true })],
  transports: { [publicChain.id]: http(publicChain.rpcUrls.default.http[0]), [localChain.id]: http(localChain.rpcUrls.default.http[0]) },
});
const query = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
if (import.meta.env.VITE_BRAND_NAME) document.title = import.meta.env.VITE_BRAND_NAME;
createRoot(document.getElementById('root')!).render(
  <StrictMode><WagmiProvider config={config} reconnectOnMount={localMode}>
    <QueryClientProvider client={query}><App /></QueryClientProvider>
  </WagmiProvider></StrictMode>,
);
