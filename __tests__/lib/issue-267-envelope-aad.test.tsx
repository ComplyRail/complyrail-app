import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { openIvmsPayload, sealIvmsPayload } from '@/lib/ivms-crypto'
import { IvmsDecryptPanel } from '@/app/payments/view/IvmsDecryptPanel'
import { PaymentDetail } from '@/app/payments/view/PaymentDetail'

vi.mock('@/lib/contract', () => ({ sha256Hex: vi.fn().mockResolvedValue('computed-hash') }))
vi.mock('@/lib/hooks', () => ({
  usePayment: () => ({ payment: null, loading: false, error: null }),
  useVasp: () => ({ vasp: null }), useAdmin: () => ({ admin: null }),
  useLedgerClock: () => ({ now: 0 }),
}))
vi.mock('@/components/WalletProvider', () => ({ useWallet: () => ({ address: null }) }))
vi.mock('@/components/Notice', () => ({ ExplorerLink: ({ children }: any) => children, TxStatus: () => null, useTx: () => ({ run: vi.fn() }) }))
vi.mock('@/components/ClockWarning', () => ({ ClockWarning: () => null }))
vi.mock('@/app/payments/view/IvmsDecryptPanel', () => ({ IvmsDecryptPanel: () => null }))
vi.mock('@/lib/config', () => ({ assetSymbol: () => 'XLM' }))
vi.mock('@/lib/format', () => ({ formatAddress: (v: string) => v, fromUnits: (v: string) => v }))
vi.mock('@/lib/ivms', () => ({ verifyIvmsPayload: vi.fn() }))
vi.mock('@/lib/ivms-crypto', () => ({ openIvmsPayload: vi.fn() }))

describe('issue 267: envelope metadata authentication', () => {
  it('seals new envelopes as v2 and authenticates version and algorithm', async () => {
    const env = JSON.parse(await sealIvmsPayload('payload', '11'.repeat(32)))
    expect(env.v).toBe(2)
    expect(env.alg).toBeTruthy()
    const changed = { ...env, alg: 'other' }
    await expect(openIvmsPayload(JSON.stringify(changed), '00'.repeat(32), '11'.repeat(32)))
      .rejects.toThrow(/unsupported|decryption|altered/i)
  })
  it('continues reading version 1 envelopes', async () => {
    const v1 = '{"v":1,"alg":"x25519-hkdf-sha256-aes256gcm","epk":"00","nonce":"00","ct":"00"}'
    await expect(openIvmsPayload(v1, '00'.repeat(32), '11'.repeat(32))).rejects.not.toThrow(/Unsupported envelope version/)
  })
})
