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

describe('issue 268: pasted envelope size validation', () => {
  it('rejects oversized envelopes before parsing', async () => {
    await expect(openIvmsPayload('x'.repeat(256 * 1024 + 1), '00'.repeat(32), '11'.repeat(32)))
      .rejects.toThrow(/size|limit|large/i)
  })
  it('documents the paste limit in the decrypt panel', () => {
    render(<IvmsDecryptPanel recipientPublicKey="" attestationHash="" />)
    expect(screen.getByText(/256\s*KiB/i)).toBeTruthy()
  })
})

