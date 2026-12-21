# Deployment

ComplyRail has two parts that deploy independently: the Soroban contract (Stellar testnet) and the dashboard with its audit index (Vercel). Both are automated with GitHub Actions; no local tooling is needed.

## 1. Contract → Stellar testnet

**Actions → Deploy to testnet → Run workflow**, then paste the admin wallet's **public** address (`G…`).

The workflow (`.github/workflows/deploy-testnet.yml`):

1. builds the contract with `stellar contract build`
2. creates a throwaway deployer key and funds it with Friendbot
3. deploys the contract; the constructor sets your address as admin, so no secret is ever needed
4. checks that `admin()` returns your address
5. opens a pull request that updates `contracts/deployments/testnet.json` with the contract ID (the workflow never pushes to `main`; merging the PR publishes the record)

Current deployment: [`CA5T254NPONJHMOA6UWKRPKW2UI3IUOQ6TWUQGP2NFPLAZWOSCVYXS5Q`](https://stellar.expert/explorer/testnet/contract/CA5T254NPONJHMOA6UWKRPKW2UI3IUOQ6TWUQGP2NFPLAZWOSCVYXS5Q)

To deploy from your machine instead (needs the [Stellar CLI](https://developers.stellar.org/docs/tools/cli) v25.2+):

```bash
bash contracts/scripts/deploy-testnet.sh G...YOUR_ADMIN_ADDRESS
```

### Deployment record flow

The workflow runs with read-only `contents` access and `pull-requests: write`. After the smoke test it pushes the updated `contracts/deployments/testnet.json` to a `deploy/record-testnet-<contractId>` branch and opens a pull request against `main`; the PR link is printed in the workflow run summary. Nothing is written to `main` by the workflow itself — a maintainer reviews and merges the PR, and the dashboard picks up the record from the published site build on the next deploy.

## 2. Dashboard and audit index → Vercel

The app uses a Next.js route handler and cannot be deployed as a static GitHub Pages export. Create a Vercel project for this repository and add these GitHub Actions repository secrets so `.github/workflows/deploy-vercel.yml` can deploy production builds:

- `VERCEL_TOKEN`: a Vercel access token
- `VERCEL_ORG_ID`: the Vercel team or account ID
- `VERCEL_PROJECT_ID`: the Vercel project ID

The dashboard reads the contract ID from `contracts/deployments/testnet.json` as bundled into the published site build, so a new contract deployment goes live once the deployment-record pull request is merged and the site is redeployed. To use a different deployment, set `NEXT_PUBLIC_CONTRACT_ID`. All supported environment variables are listed in [`.env.example`](./.env.example); the build runs `npm run check:env` and fails if the contract ID is absent or any configured public value is invalid.

| Variable | Default |
|---|---|
| `NEXT_PUBLIC_CONTRACT_ID` | value in `contracts/deployments/testnet.json` (as published in the site build) |
| `NEXT_PUBLIC_RPC_URL` | `https://soroban-testnet.stellar.org` |
| `NEXT_PUBLIC_NETWORK_PASSPHRASE` | `Test SDF Network ; September 2015` |
| `TURSO_DATABASE_URL` | Turso database URL (`libsql://...`) |
| `TURSO_AUTH_TOKEN` | database authentication token |
| `CRON_SECRET` | random secret used to authenticate the indexer cron endpoint |

Create a Turso database and token, then add all three server-only variables above to the Vercel project. The `/api/audit/index` endpoint creates its tables automatically. On its first run it backfills the history still available from RPC (up to 115,000 ledgers); events already outside RPC retention cannot be recovered by this indexer. Vercel Cron calls it daily; each run saves the RPC cursor and unique event IDs transactionally, so interrupted runs resume without duplicate events. The audit page reads stored events and uses Stellar RPC only when the index is empty.

To run the indexer manually, send a GET request to `/api/audit/index` with `Authorization: Bearer <CRON_SECRET>`. The endpoint rejects requests without the configured secret.

## Content-Security-Policy (static export)

The static GitHub Pages export has no server to set response headers, so the dashboard ships its policy as a `<meta http-equiv="Content-Security-Policy">` tag rendered by `app/layout.tsx` from `buildCsp()` in `lib/csp.ts`. Every exported page carries the same policy:

| Directive | Value |
|---|---|
| `default-src` | `'self'` |
| `script-src` | `'self'`, the RPC origin (`NEXT_PUBLIC_RPC_URL`, default `https://soroban-testnet.stellar.org`), and the wallet module origins (`albedo.link`, `xbull.app`, `wallet.xbull.app`, `rabet.io`, `lobstr.co`, `wallet.lobstr.co`, `hana.onekey.so`) |
| `connect-src` | `'self'`, the RPC origin over `https` and `wss`, and the same wallet origins |
| `style-src` | `'self' 'unsafe-inline'` (Next.js inlines the critical CSS and font-face rules) |
| `img-src` / `font-src` | `'self' data:` |
| `frame-src` | `'self'`, `https://albedo.link`, `https://wallet.xbull.app` |
| `object-src` | `'none'` |
| `base-uri` / `form-action` | `'self'` |

The RPC origin is read at build time from `NEXT_PUBLIC_RPC_URL`, so pointing the dashboard at a different RPC host only requires rebuilding with that variable set — no code change. Wallet extensions inject their own scripts and open a `postMessage` channel, which is why their origins are listed in `script-src` and `connect-src`; a wallet that is not in the list must be added to `WALLET_ORIGINS` in `lib/csp.ts` (or passed as `extraOrigins`).

After changing the policy, verify in a browser that the wallet connects and that a signed write (for example registering a VASP) still succeeds, and check the console for CSP violations.

## 3. Demo data (optional)

**Actions → Seed testnet demo data** runs a full flow against the deployed contract:

- registers two demo VASPs and sets XLM thresholds
- submits four payments: one instant settlement, one attested and released, one rejected and refunded, one left pending

It signs as the admin, so it needs an environment secret named `TESTNET_ADMIN_SECRET` that holds the admin's **testnet** secret key. Never use a mainnet key.

The workflow is restricted to the `main` branch and runs in the `testnet-seed` GitHub environment, which requires reviewer approval before the secret is exposed.

One-time setup (Settings → Environments → New environment → `testnet-seed`):

1. add required reviewers (at least one maintainer)
2. add an environment secret `TESTNET_ADMIN_SECRET` with the admin's testnet secret key (`S…`)
3. optionally restrict deployment branches to `main`

### Rotating `TESTNET_ADMIN_SECRET`

Rotate the key if it is ever exposed, or when the admin key changes:

1. generate a new keypair with the Stellar CLI: `stellar keys generate admin-rotated --network testnet`
2. fund the new account with Friendbot, then set it as the contract admin (`set_admin`, or redeploy with the new address as constructor admin)
3. update the `TESTNET_ADMIN_SECRET` environment secret in the `testnet-seed` environment to the new secret key
4. run **Actions → Seed testnet demo data** from `main` and approve the run; it fails fast if the secret does not match the contract admin
5. delete the old key from any local `.env.local` files and revoke it wherever it was stored

The seed script is idempotent: it writes a run marker to `contracts/deployments/testnet-seed.json` holding the demo VASP addresses and the steps already completed, and a re-run skips those steps. To reset the demo data, delete `contracts/deployments/testnet-seed.json` (and, for a clean contract, redeploy it) and run the workflow again.

## Asset registry (`config/assets.json`)

The dashboard's asset list comes from `config/assets.json`, read at build time. Change it and rebuild; no code change is needed. Each entry is:

| Field | Required | Rule |
|---|---|---|
| `symbol` | yes | 1–12 uppercase letters or digits, unique in the file |
| `native` | for XLM only | `true` for the native asset; it must not have an `issuer` |
| `issuer` | for issued assets | a valid Stellar public key (`G…`) |

Example:

```json
[
  { "symbol": "XLM", "native": true },
  { "symbol": "USDC", "issuer": "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" }
]
```

An invalid entry stops the build with an error that names the entry. The issuer must match the network the dashboard is built for (the testnet USDC issuer above is for testnet only).

## npm peer-dependency compatibility

The dashboard install commands currently use `--legacy-peer-deps` because the locked wallet dependency tree contains a known peer-dependency version conflict:

- The application declares `@stellar/stellar-sdk` as `^16.4.1`.
- `@creit.tech/stellar-wallets-kit@2.5.0` depends on `@trezor/connect-plugin-stellar@10.0.0-alpha.1`.
- That Trezor Stellar plugin declares the peer requirement `@stellar/stellar-sdk@^13.3.0`, which does not include the application's version 16.x.

With npm's strict peer-dependency resolution, a normal `npm install` or `npm ci` can fail with `ERESOLVE` for this incompatible peer range. The `--legacy-peer-deps` option tells npm to proceed without enforcing that peer constraint; it does not resolve or change the underlying version mismatch.

For now, use the flag consistently for local installs and CI installs. Remove it only after the wallet/Trezor dependency chain is updated to declare a peer range compatible with the application's Stellar SDK version, and a clean install has been verified.

## Local development

For the audit page, provide `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in `.env.local`. Set `CRON_SECRET` there to call the local indexer endpoint with the same bearer authentication.

```bash
npm install --legacy-peer-deps
npm run dev                 # http://localhost:3000
npm test -- --run
npm run type-check && npm run lint

cd contracts/complyrail && cargo test
```
