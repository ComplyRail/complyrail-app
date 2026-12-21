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

describe('issue 269: decrypted plaintext controls', () => {
  it('clears decrypted plaintext when Hide decrypted payload is pressed', async () => {
    vi.mocked(openIvmsPayload).mockResolvedValueOnce('{"name":"Private"}')
    render(<IvmsDecryptPanel recipientPublicKey="key" attestationHash="computed-hash" />)
    fireEvent.change(screen.getByPlaceholderText(/Encrypted payload/), { target: { value: '{}' } })
    fireEvent.change(screen.getByPlaceholderText(/private key/i), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Decrypt' }))
    expect(await screen.findByText('{"name":"Private"}')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Hide decrypted payload/i }))
    expect(screen.queryByText('{"name":"Private"}')).toBeNull()
  })
})

