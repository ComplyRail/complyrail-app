import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TxStatus } from '@/components/Notice'

describe('TxStatus transaction result announcements', () => {
  it('marks a successful transaction result as a live, focusable status', () => {
    render(<TxStatus pending={false} error={null} done="Payment submitted" />)
    const status = screen.getByText(/Payment submitted/)

    expect(status).toHaveAttribute('role', 'status')
    expect(status).toHaveAttribute('tabindex', '-1')
  })

  it('marks a failed transaction result as a live, focusable status', () => {
    render(<TxStatus pending={false} error="Transaction failed" done={null} />)
    const status = screen.getByText('Transaction failed')

    expect(status).toHaveAttribute('role', 'alert')
    expect(status).toHaveAttribute('tabindex', '-1')
  })
})
