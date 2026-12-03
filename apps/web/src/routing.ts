const routes = new Set(['landing','earn','borrow','portfolio','markets','history','docs',
  'explore','analytics','settings','strategies','create','fund','emergency','security']);
const docsRoute = /^docs\/[a-z0-9-]+$/;

export function routePath(route: string) {
  return route === 'landing' ? '/' : route === 'history' ? '/activity' : '/' + route;
}

function resolveRoute(route: string, readOnly: boolean) {
  if (route === 'overview') return readOnly ? 'earn' : 'analytics';
  if (route === 'vaults') return 'portfolio';
  if (route === 'activity') return 'history';
  return routes.has(route) || docsRoute.test(route) ? route : 'unavailable';
}

export function isAppPath(path: string, readOnly: boolean) {
  return resolveRoute(path.slice(1).replace(/\/$/, '') || 'landing', readOnly) !== 'unavailable';
}

export function readRoute(readOnly: boolean) {
  const fragment = location.pathname === '/' ? resolveRoute(location.hash.slice(1), readOnly) : 'unavailable';
  return fragment !== 'unavailable' ? fragment :
    resolveRoute(location.pathname.slice(1).replace(/\/$/, '') || 'landing', readOnly);
}

export function normalizeRoute(readOnly: boolean) {
  const route = readRoute(readOnly);
  if (route !== 'unavailable' && routePath(route) !== location.pathname) {
    const fragment = location.pathname === '/' ? '' : location.hash;
    history.replaceState(history.state, '', routePath(route) + location.search + fragment);
  } else if (route === 'landing' && location.hash === '#landing') {
    history.replaceState(history.state, '', '/' + location.search);
  }
  return route;
}

export function navigate(path: string) {
  if (path === location.pathname + location.search + location.hash) return;
  history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
