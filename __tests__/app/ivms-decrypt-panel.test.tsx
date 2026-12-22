import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { IvmsDecryptPanel } from '@/app/payments/view/IvmsDecryptPanel'

const { openIvmsPayload, sha256Hex } = vi.hoisted(() => ({
  openIvmsPayload: vi.fn(),
  sha256Hex: vi.fn(),
}))

vi.mock('@/lib/ivms-crypto', () => ({ openIvmsPayload }))
vi.mock('@/lib/contract', () => ({ sha256Hex }))

describe('IvmsDecryptPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows a clear invalid JSON message and the computed hash result', async () => {
    openIvmsPayload.mockResolvedValue('decrypted but not JSON')
    sha256Hex.mockResolvedValue('expected-hash')
    render(<IvmsDecryptPanel recipientPublicKey="public" attestationHash="expected-hash" />)

    fireEvent.change(screen.getByPlaceholderText('Encrypted payload (JSON envelope)'), { target: { value: '{}' } })
    fireEvent.change(screen.getByPlaceholderText('Your private key (64 hex characters)'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Decrypt' }))

    await waitFor(() => expect(screen.getByText(/Matches the attestation hash/)).toBeInTheDocument())
    expect(screen.getByText('Decrypted text is not valid JSON.')).toBeInTheDocument()
    expect(screen.getByText('decrypted but not JSON')).toBeInTheDocument()
  })
})
