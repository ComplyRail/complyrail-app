// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ events: [] as unknown[], live: vi.fn() }))
vi.mock('@/lib/config', () => ({ config: { contractId: 'CONTRACT' } }))
vi.mock('@/lib/audit-store', () => ({ auditStore: { listEvents: vi.fn(async () => state.events) } }))
vi.mock('@/lib/contract', () => ({ listAuditEvents: state.live }))
import { GET } from '@/app/api/audit/route'

beforeEach(() => { state.events = []; state.live.mockReset() })

describe('GET /api/audit fallback cache', () => {
  it('reuses the live fallback result for repeated requests from the same client', async () => {
    const result = { events: [], truncated: false, window: { fallback: true } }
    state.live.mockResolvedValue(result)
    const request = () => new Request('http://localhost/api/audit', { headers: { 'x-forwarded-for': '192.0.2.1' } })

    expect(await (await GET(request())).json()).toEqual(result)
    expect(await (await GET(request())).json()).toEqual(result)
    expect(state.live).toHaveBeenCalledTimes(1)
  })
})
