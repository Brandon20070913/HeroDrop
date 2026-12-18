# CapeSwap production on Render

How the live site (www.capeswap.com) is set up. Nothing here holds a key or a private value: those
are typed into Render once and live only there.

## The two setup files

| File                     | Service                                                           | Who uses it                                   |
| ------------------------ | ----------------------------------------------------------------- | --------------------------------------------- |
| `render.yaml`            | staging, `herodrop-staging-55jfd` (free plan, password gate)      | Render, for staging. Leave it as it is.       |
| `render-production.yaml` | production, `capeswap-production` (paid, one server, no password) | Only when the production Blueprint is created |

Every setting in `render-production.yaml` has a comment saying what it does. Values that are secret
or that only exist after Live is set up (Sharetribe Live IDs, live Stripe keys, your Live user ID)
are `sync: false`: Render asks for each one when the Blueprint is created.

## Creating the production service (launch day)

1. Render > **New** > **Blueprint** > the CapeSwap GitHub repository, branch `main`.
2. Blueprint file path: `render-production.yaml`.
3. Render lists every `sync: false` setting. Type the **live** values (where each comes from: the
   go-live readiness report, section 3).
4. Create. Render builds and starts the server. It gets visitors once `/healthz` answers.
5. The new service only deploys when you press **Manual Deploy** (staging still deploys by itself
   from `main`). Check a change on staging first, then deploy production.

## Trying it before the domains point to it

`CAPESWAP_REDIRECT_TO_ROOT_HOST=true` sends every other host (also the service's own `onrender.com`
address) to www.capeswap.com, which still shows the coming soon page until the DNS change. To try
the service on its `onrender.com` address first, set that setting to `false` for that time (Render
restarts the server; no new build), then back to `true`.

## Pointing capeswap.com here

1. In Render, on the production service: **Settings > Custom Domains**, add `www.capeswap.com`.
   Render adds `capeswap.com` too and sends it on to www.
2. Remove both names from the coming soon service.
3. Change the DNS records as Render shows them (today www.capeswap.com sends visitors to
   capeswap.com: that flips).
4. In Stripe **live** mode: register both names under **Payment method domains** before turning
   `CHECKOUT_WALLETS` on.

## What the code does on production (and not on staging)

"Production" means the main address (`REACT_APP_MARKETPLACE_ROOT_URL`) is `capeswap.com` or
`www.capeswap.com`. Staging's address never matches.

| What                          | Production                                                                                                                      | Staging and your computer                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Search engines                | allowed: `robots.txt` lists the public pages and the sitemap on www.capeswap.com                                                | blocked: `robots.txt` says `Disallow: /`, every answer has `X-Robots-Tag: noindex` |
| Override                      | `CAPESWAP_SEARCH_ENGINES=block` hides the site                                                                                  | `CAPESWAP_SEARCH_ENGINES=allow` would let search engines in (don't)                |
| Other hosts                   | with `CAPESWAP_REDIRECT_TO_ROOT_HOST=true`: 301 to the same page on www                                                         | setting not set: nothing changes                                                   |
| Password gate                 | none; a warning in the log if `BASIC_AUTH_*` is set                                                                             | as before                                                                          |
| CapeSwap labels               | locked off, even with their switches on, unless `CAPESWAP_LABELS_ALLOW_LIVE=true` (a live Stripe key `pk_live_` locks them too) | as before                                                                          |
| Premium and Gold Join buttons | the links in `REACT_APP_PREMIUM_MONTHLY_URL`, `REACT_APP_PREMIUM_YEARLY_URL`, `REACT_APP_GOLD_JOIN_URL`; hidden without them    | the test links, while the Stripe key is a test key                                 |

On every site:

- `GET /healthz` answers `{ "ok": true }` before anything else (no password, no redirect, no
  Sharetribe call, never cached).
- http goes to https (`SERVER_SHARETRIBE_REDIRECT_SSL`, or `REACT_APP_SHARETRIBE_USING_SSL`).
- Each server error is one line in the log, starting `[server-error]`: time, what failed, status,
  message, the request's method and path, the route and a short stack. Keys, tokens, cookies,
  emails, query strings and request bodies are never printed. Errors also go to Sentry when
  `REACT_APP_SENTRY_DSN` is set.
- The start-up log says `[capeswap-site] WARNING: ...` when a setting doesn't fit the site.

## AI spending

Three brakes, from softest to hardest:

1. Each person's daily and per-minute counts for each AI feature (in the server's memory).
2. `AI_SITE_DAILY_LIMIT` (calls a day, whole site) and `AI_DAILY_BUDGET_USD` (estimated dollars a
   day). Both start again at every deploy or restart.
3. **The monthly spend limit in the Anthropic console. This is the real cap: set it before the AI
   switches go on.**
