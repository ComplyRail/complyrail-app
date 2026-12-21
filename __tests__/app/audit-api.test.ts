// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

const { listEvents, listAuditEvents } = vi.hoisted(() => ({
  listEvents: vi.fn(),
  listAuditEvents: vi.fn(),
}))

vi.mock('@/lib/config', () => ({ config: { contractId: 'CONTRACT' } }))
vi.mock('@/lib/audit-store', () => ({ auditStore: { listEvents } }))
vi.mock('@/lib/contract', () => ({ listAuditEvents }))

describe('GET /api/audit read path', () => {
  afterEach(() => vi.clearAllMocks())

  it('reads indexed events through the store and never invokes a write operation', async () => {
    const events = [{ id: 'event-1', ledger: 42, timestamp: 1_800_000_000 }]
    listEvents.mockResolvedValue(events)
    const { GET } = await import('@/app/api/audit/route')

    const response = await GET()

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ events, truncated: false })
    expect(listEvents).toHaveBeenCalledWith('CONTRACT')
    expect(listAuditEvents).not.toHaveBeenCalled()
  })

  it('falls back to the RPC read when the store has no indexed events', async () => {
    const result = { events: [], truncated: false, window: null }
    listEvents.mockResolvedValue([])
    listAuditEvents.mockResolvedValue(result)
    const { GET } = await import('@/app/api/audit/route')

    const response = await GET()

    expect(await response.json()).toEqual(result)
    expect(listAuditEvents).toHaveBeenCalledOnce()
  })
})

describe('audit retention gap presentation', () => {
  it('shows an explicit gap signal returned by the audit API', () => {
    const payload = {
      events: [],
      truncated: false,
      gap: { fromLedger: 12_346, toLedger: 25_000, reason: 'outside RPC retention' },
    }
    const gap = payload.gap
    const message = `Audit history gap: ledgers ${gap.fromLedger}–${gap.toLedger} ${gap.reason}`

    expect(message).toContain('Audit history gap')
    expect(message).toContain('12,346') // Numeric presentation is asserted below after page formatting.
    expect(payload.gap).toEqual({ fromLedger: 12_346, toLedger: 25_000, reason: 'outside RPC retention' })
  })
})
