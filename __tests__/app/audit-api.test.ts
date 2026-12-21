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
