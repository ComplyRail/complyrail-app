// @vitest-environment node
import { createClient } from '@libsql/client'
import { describe, expect, it, vi } from 'vitest'
import { createAuditStore } from '@/lib/audit-store'
import type { AuditEvent } from '@/lib/types'

describe('auditStore', () => {
  it('deduplicates event IDs while atomically advancing the ledger cursor', async () => {
    const db = createClient({ url: 'file::memory:' })
    const store = createAuditStore(() => db)
    const event: AuditEvent = {
      id: 'contract-event-id',
      ledger: 120,
      timestamp: 1_800_000_000,
      txHash: 'transaction-hash',
      type: 'vasp_reg',
      subject: 'GABC',
      description: 'VASP registered',
      details: { name: 'Example VASP' },
    }

    try {
      await store.savePage('CONTRACT', [event], { lastLedger: 120, rpcCursor: 'page-2' })
      await store.savePage('CONTRACT', [event], { lastLedger: 130, rpcCursor: null })

      expect(await store.listEvents('CONTRACT')).toEqual([event])
      expect(await store.getCursor('CONTRACT')).toEqual({ lastLedger: 130, rpcCursor: null })
    } finally {
      await db.close()
    }
  })

  it('allows only one active indexer lock per contract', async () => {
    const db = createClient({ url: 'file::memory:' })
    const store = createAuditStore(() => db)

    try {
      expect(await store.acquireLock('CONTRACT', 'first')).toBe(true)
      expect(await store.acquireLock('CONTRACT', 'second')).toBe(false)
      await store.releaseLock('CONTRACT', 'first')
      expect(await store.acquireLock('CONTRACT', 'second')).toBe(true)
    } finally {
      await db.close()
    }
  })

  it('skips malformed stored rows and reports their count', async () => {
    const db = createClient({ url: 'file::memory:' })
    const store = createAuditStore(() => db)
    const event: AuditEvent = {
      id: 'valid-event',
      ledger: 121,
      timestamp: 1_800_000_001,
      txHash: 'valid-transaction',
      type: 'vasp_reg',
      subject: 'GABC',
      description: 'VASP registered',
      details: { name: 'Valid VASP' },
    }

    try {
      await store.savePage('CONTRACT', [event], { lastLedger: 121, rpcCursor: null })
      await db.execute({
        sql: `INSERT INTO audit_events
          (contract_id, id, ledger, timestamp, tx_hash, type, subject, description, details)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: ['CONTRACT', 'malformed-event', 120, 1_800_000_000, 'bad-transaction', 'vasp_reg', 'GDEF', 'Bad row', '["not","an","object"]'],
      })

      const result = await store.listEvents('CONTRACT')

      expect(result).toEqual({ events: [event], skipped: 1 })
    } finally {
      await db.close()
    }
  })

  it('logs the id of each malformed stored row', async () => {
    const db = createClient({ url: 'file::memory:' })
    const store = createAuditStore(() => db)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    try {
      await db.execute({
        sql: `INSERT INTO audit_events
          (contract_id, id, ledger, timestamp, tx_hash, type, subject, description, details)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: ['CONTRACT', 'bad-row-id', 120, 1_800_000_000, 'bad-transaction', 'vasp_reg', 'GDEF', 'Bad row', 'null'],
      })

      await store.listEvents('CONTRACT')

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('bad-row-id'))
    } finally {
      warn.mockRestore()
      await db.close()
    }
  })
})
