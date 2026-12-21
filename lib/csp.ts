/**
 * Content-Security-Policy for the static dashboard export.
 *
 * The dashboard only talks to the Soroban RPC host and to browser wallet
 * extensions (Freighter, xBull, Albedo, Rabet, Lobstr, Hana, …). Wallet
 * extensions inject their own scripts and open a postMessage channel, so
 * `script-src` allows the RPC origin plus the wallet module origins, and
 * `connect-src` allows the RPC host (https + wss) and the wallet bridges.
 */

/** Origins the Stellar Wallets Kit modules talk to (Albedo, xBull, Rabet, …). */
export const WALLET_ORIGINS = [
  'https://albedo.link',
  'https://xbull.app',
  'https://wallet.xbull.app',
  'https://rabet.io',
  'https://lobstr.co',
  'https://wallet.lobstr.co',
  'https://hana.onekey.so',
]

/** Default Soroban RPC host, used when NEXT_PUBLIC_RPC_URL is unset. */
export const DEFAULT_RPC_URL = 'https://soroban-testnet.stellar.org'

/** Returns the origin of `url`, or the default RPC origin when it is invalid. */
export function rpcOrigin(url: string | undefined): string {
  try {
    return new URL(url || DEFAULT_RPC_URL).origin
  } catch {
    return new URL(DEFAULT_RPC_URL).origin
  }
}

/** WebSocket origin for the RPC host (Soroban RPC streams events over wss). */
export function rpcSocketOrigin(url: string | undefined): string {
  const origin = rpcOrigin(url)
  return origin.replace(/^http/, 'ws')
}

export interface CspOptions {
  /** Value of NEXT_PUBLIC_RPC_URL; defaults to the testnet RPC host. */
  rpcUrl?: string
  /** Extra origins allowed for scripts/connections (e.g. a custom wallet bridge). */
  extraOrigins?: string[]
}

/**
 * Builds the CSP string for the static export. `'unsafe-inline'` is required
 * for styles because Next.js inlines the critical CSS and the font-face rules
 * of the static export; scripts stay restricted to the RPC host and wallet
 * modules.
 */
export function buildCsp({ rpcUrl, extraOrigins = [] }: CspOptions = {}): string {
  const rpc = rpcOrigin(rpcUrl)
  const rpcWs = rpcSocketOrigin(rpcUrl)
  const wallets = [...WALLET_ORIGINS, ...extraOrigins]
  const scriptSrc = ["'self'", rpc, ...wallets].join(' ')
  const connectSrc = ["'self'", rpc, rpcWs, ...wallets].join(' ')

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src ${connectSrc}`,
    "frame-src 'self' https://albedo.link https://wallet.xbull.app",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}
