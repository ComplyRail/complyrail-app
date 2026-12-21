import { ASSET_DECIMALS } from './config'

/**
 * The single truncation rule for on-chain identifiers: keep a prefix and an
 * optional suffix, separated by one ellipsis. Short values are left untouched
 * so truncation never makes an identifier longer than the original.
 */
export function truncateIdentifier(value: string, leading = 6, trailing = 6): string {
  if (!value || value.length <= leading + trailing + 3) return value
  return `${value.slice(0, leading)}...${trailing > 0 ? value.slice(-trailing) : ''}`
}

/** Stellar addresses and contract IDs are 56 characters: G/C + 55. */
export function formatAddress(address: string): string {
  return truncateIdentifier(address, 4, 4)
}

/** Hex hashes and references are typically 64 characters. */
export function formatHash(hash: string): string {
  return truncateIdentifier(hash, 6, 6)
}

/** Shorten a long hex value while keeping both ends readable, e.g. for a table cell. */
export function truncateMiddle(value: string, head = 8, tail = 8): string {
  if (!value || value.length <= head + tail + 1) return value
  return `${value.slice(0, head)}…${value.slice(-tail)}`
}

/**
 * Returns true when the value looks like a Stellar address (G... 56 chars) or
 * a transaction / contract hash (64 hex characters). These are the only values
 * that should be abbreviated in the UI.
 */
export function isStellarAddressOrHash(value: string): boolean {
  if (!value) return false
  // Stellar public key: starts with G, 56 base32 characters
  if (/^G[A-Z2-7]{55}$/.test(value)) return true
  // Stellar contract ID: starts with C, 56 base32 characters
  if (/^C[A-Z2-7]{55}$/.test(value)) return true
  // Transaction or ledger hash: 64 hex characters
  if (/^[0-9a-fA-F]{64}$/.test(value)) return true
  return false
}

/**
 * Convert a human amount ("12.5") to the contract's integer units
 * (stroops, 7 decimals). Throws on invalid input instead of rounding.
 */
export function toUnits(amount: string, decimals = ASSET_DECIMALS): bigint {
  const trimmed = amount.trim()
  if (!/^\d+(\.\d+)?$/.test(trimmed)) throw new Error(`Invalid amount: "${amount}"`)
  const [whole, frac = ''] = trimmed.split('.')
  if (frac.length > decimals) throw new Error(`Too many decimal places (max ${decimals})`)
  const units = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, '0') || '0')
  if (units > MAX_I128) throw new Error('Amount is too large for the contract')
  return units
}

/** Largest value the contract accepts for amounts (Soroban i128). */
export const MAX_I128 = (1n << 127n) - 1n

/** Convert integer units back to a human string, trimming trailing zeros. */
export function fromUnits(units: bigint | string, decimals = ASSET_DECIMALS): string {
  const v = BigInt(units)
  const neg = v < 0n
  const abs = neg ? -v : v
  const base = 10n ** BigInt(decimals)
  const whole = abs / base
  const frac = (abs % base).toString().padStart(decimals, '0').replace(/0+$/, '')
  return `${neg ? '-' : ''}${whole.toLocaleString('en-US')}${frac ? '.' + frac : ''}`
}

/** True when a requested amount is larger than the available balance. Unknown balance never blocks. */
export function exceedsBalance(amount: bigint, balance: bigint | null): boolean {
  return balance !== null && amount > balance
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

export function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2) throw new Error('Invalid hex')
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

/** VASP encryption keys are 32 bytes, written as 64 hex characters. */
export const VASP_KEY_HEX_LENGTH = 64

/**
 * X25519 low-order points (order 1, 2, 4 and 8), including the all-zero key.
 * Encrypting to any of them yields an all-zero shared secret, so they are
 * rejected by the contract and must be rejected here too.
 */
const LOW_ORDER_X25519_HEX = [
  '00'.repeat(32),
  '01' + '00'.repeat(31),
  'e0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800',
  '5f9c95bca3508c24b1d0b1559c83ef5b04445cc4581c8e86d8224eddd09f1157',
  'ec' + 'ff'.repeat(30) + '7f',
  'ed' + 'ff'.repeat(30) + '7f',
  'ee' + 'ff'.repeat(30) + '7f',
]

/** Returns a user-facing error for a malformed VASP key, or null when it is valid. */
export function vaspKeyError(hex: string): string | null {
  if (!hex) return 'Encryption key is required'
  if (hex.length !== VASP_KEY_HEX_LENGTH || !/^[0-9a-fA-F]+$/.test(hex)) {
    return `Encryption key must be 32 bytes as ${VASP_KEY_HEX_LENGTH} hex characters (got ${hex.length})`
  }
  if (LOW_ORDER_X25519_HEX.includes(hex.toLowerCase())) {
    return 'Encryption key is an all-zero or low-order X25519 point; choose a different key'
  }
  return null
}

/** Parse a VASP encryption key, throwing the same message as `vaspKeyError`. */
export function parseVaspKey(hex: string): Uint8Array {
  const err = vaspKeyError(hex)
  if (err) throw new Error(err)
  return hexToBytes(hex)
}
