# Operating costs

Local build, test and Anvil fork state use free tools. Public mainnet reads share endpoint capacity. No paid API or AI service is required.

Cloudflare Workers Free documents 100,000 requests a day, a 10 ms CPU budget and 50 subrequests per invocation. Cloudflare Pages Free documents 500 builds per month. D1 Free documents 10 databases, up to 500 MB per database and 50 queries per invocation. Check the account’s current quota before enabling any service. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

The one-minute cron is for best-effort read-only monitoring. Propagation, scheduling, public RPC outages and lag in finality can delay index updates. The index scans at most 1,000 finalized blocks and 500 events per run. A sustained volume above that bound requires smaller chunks or a revised indexing design. The API limiter is per isolate. The local read-only executor is a manual fallback. [Cron triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

Elysium mainnet writes would require HYPE. Estimate each actual transaction against the intended mainnet state and budget above the returned estimate. Local fork gas measurements cannot establish a current mainnet fee. No live transaction is required to build or test.

## Phase 2

Local D1 migrations and persisted cron heartbeat were exercised in Wrangler. Hosted D1 and Pages require a free owner account and separate authorization. Read-only market snapshots come from an explicit pinned RPC run. The public report endpoint is cacheable and performs no per-request public RPC calls. The local nonce journal uses SQLite without a hosted service. Replacement and recovery probes run only on disposable loopback Anvil.

## Phase 3 beta

One venue is sampled per minute and each of the nine configured venues gets a slot every nine minutes. The schedule leaves room below the 20-minute freshness cutoff for a missed refresh. The Worker stores one current snapshot per venue and keeps up to seven days of rolling observations. `/discovery` and `/discovery/history` read D1 with 30- and 60-second cache headers. `/network` caches successful results in an isolate for five seconds. The public API limits an individual client to 60 requests a minute per isolate. These conditions were exercised in local Wrangler. Hosted resource usage and public RPC quota still need measurement after owner authorization. The beta leaves the optional finalized vault index unset.
