// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ page: null as unknown }))
vi.mock('@/lib/config', () => ({ config: { contractId: 'CONTRACT' } }))
vi.mock('@/lib/audit-store', () => ({ auditStore: { listEvents: vi.fn(async () => state.page) } }))
vi.mock('@/lib/contract', () => ({ listAuditEvents: vi.fn() }))
import { GET } from '@/app/api/audit/route'
import { auditStore } from '@/lib/audit-store'

describe('GET /api/audit pagination', () => {
  it('returns a bounded page and continuation cursor', async () => {
    const page = { events: [{ id: 'event-1', ledger: 100, timestamp: 1000 }], nextCursor: '100:1000:event-1' }
    state.page = page
    vi.mocked(auditStore.listEvents).mockResolvedValueOnce(page as never)
    const response = await GET(new Request('http://localhost/api/audit?limit=1'))

    expect(await response.json()).toMatchObject(page)
  })
})
