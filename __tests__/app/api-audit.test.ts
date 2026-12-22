// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ events: [] as unknown[], live: vi.fn() }))

vi.mock('@/lib/config', () => ({ config: { contractId: 'CONTRACT' } }))
vi.mock('@/lib/audit-store', () => ({ auditStore: { listEvents: vi.fn(async () => state.events) } }))
vi.mock('@/lib/contract', () => ({ listAuditEvents: state.live }))

import { GET } from '@/app/api/audit/route'
import { auditStore } from '@/lib/audit-store'

beforeEach(() => {
  state.events = []
  state.live.mockReset()
})

describe('GET /api/audit', () => {
  it('reports a partial indexed window and checkpoint metadata', async () => {
    state.events = [
      { id: 'new', ledger: 190, timestamp: 1900 },
      { id: 'old', ledger: 100, timestamp: 1000 },
    ]
    const response = await GET()
    const body = await response.json()

    expect(body).toMatchObject({
      truncated: true,
      window: { startLedger: 100, latestLedger: 190, fallback: false },
    })
    expect(body.lastIndexedLedger).toBe(190)
    expect(state.live).not.toHaveBeenCalled()
  })

})
