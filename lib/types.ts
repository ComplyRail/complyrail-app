// App-side view of the ComplyRail contract types (contracts/complyrail/src/lib.rs).

export type Role = 'admin' | 'vasp' | 'inactive-vasp' | 'viewer'

/** IVMS101 version submitted on-chain and embedded in every payload. Change it in one place only. */
export const IVMS101_VERSION = 'IVMS101.2023'

export enum VaspStatus {
  Active = 'active',
  Suspended = 'suspended',
  Revoked = 'revoked',
}

export enum PaymentStatus {
  Pending = 'pending',
  Queried = 'queried',
  Released = 'released',
  Rejected = 'rejected',
  Cancelled = 'cancelled',
  Reclaimed = 'reclaimed',
}

export interface VaspEntry {
  address: string
  name: string
  jurisdiction: string
  /** hex-encoded 32-byte key used off-chain to encrypt IVMS101 payloads */
  publicKey: string
  status: VaspStatus
  addedAt: number
  expiresAt?: number
}

export interface PaymentRecord {
  id: string
  fromVasp: string
  toVasp: string
  beneficiary: string
  /** Stellar Asset Contract address */
  asset: string
  /** integer units (stroops) as a decimal string */
  amount: string
  status: PaymentStatus
  requiresAttestation: boolean
  attestationHash?: string
  /** Optional off-chain reference (32 bytes, hex) supplied at submission. */
  externalRef?: string
  ivmsVersion?: string
  attestedAt?: number
  /** Set when the beneficiary VASP raised a query. */
  queriedAt?: number
  /** Set when the originator amended the attestation. */
  amendedAt?: number
  /** Set when the beneficiary VASP confirms it checked the IVMS101 payload. */
  acknowledgedAt?: number
  createdAt: number
  /** ledger sequence at submission */
  createdLedger: number
  expiresAt: number
  resolvedAt?: number
  /** ledger sequence at release, rejection or reclaim */
  resolvedLedger?: number
}

export type AuditEventType =
  | 'vasp_reg'
  | 'vasp_upd'
  | 'thr_set'
  | 'exp_cap'
  | 'min_amt'
  | 'open_lim'
  | 'admin_chg'
  | 'adm_prop'
  | 'adm_acc'
  | 'adm_canc'
  | 'pay_sub'
  | 'att_sub'
  | 'att_amd'
  | 'att_ack'
  | 'pay_rel'
  | 'pay_rej'
  | 'pay_canc'
  | 'pay_qry'
  | 'pay_recl'

export interface AuditEvent {
  id: string
  ledger: number
  timestamp: number
  txHash: string
  type: AuditEventType
  /** subject of the event: VASP / asset address, or payment id */
  subject: string
  description: string
  details?: Record<string, string>
}

export interface ThresholdRow {
  asset: string
  jurisdiction: string
  /** integer units */
  amount: bigint
}
