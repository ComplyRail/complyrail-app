'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useLedgerClock, useRole, useVasp } from '@/lib/hooks'
import { StatusBadge } from '@/components/StatusBadge'
import { ClockWarning } from '@/components/ClockWarning'
import { CopyButton } from '@/components/CopyButton'
import { ExplorerLink, TxStatus, useTx } from '@/components/Notice'
import { useWallet } from '@/components/WalletProvider'
import { formatAddress, vaspKeyError } from '@/lib/format'
import { rotateVaspKey } from '@/lib/contract'
import { expiryState } from '@/lib/vasp-expiry'

export function VaspDetail({ address }: { address: string }) {
  const { vasp, loading, error, reload } = useVasp(address)
  const clock = useLedgerClock()
  const { address: walletAddress } = useWallet()
  const { role } = useRole(walletAddress)
  const tx = useTx()
  const [rotating, setRotating] = useState(false)
  const [newKey, setNewKey] = useState('')
  const isAdmin = role === 'admin'
  const keyError = newKey ? vaspKeyError(newKey.trim()) : null
  const canRotate = !!newKey.trim() && !keyError && !tx.pending

  const submitRotation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canRotate) return
    const ok = await tx.run(`Rotated encryption key for ${vasp?.name ?? formatAddress(address)}`, s =>
      rotateVaspKey(s, address, newKey.trim().toLowerCase()).then(() => true),
    )
    if (ok) {
      setNewKey('')
      setRotating(false)
      reload()
    }
  }

  if (loading) {
    return (
      <Shell>
        <p className="text-center text-muted-foreground">Loading from contract…</p>
      </Shell>
    )
  }

  if (error || !vasp) {
    return (
      <Shell>
        <p className="text-center text-red-600">VASP {formatAddress(address)} not found.</p>
      </Shell>
    )
  }

  const expiry = expiryState(vasp.expiresAt, clock.now)

  return (
    <Shell>
      <div className="mb-6">
        <Link href="/vasps" className="text-sm text-primary hover:underline">
          ← Back to VASP Directory
        </Link>
      </div>

      <div className="mb-8 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold">{vasp.name}</h1>
        <StatusBadge status={vasp.status} type="vasp" />
      </div>

      <ClockWarning clock={clock} />

      <div className="bg-card border border-border rounded-lg p-6 mb-6 space-y-4 text-sm">
        <Row label="Address">
          <ExplorerLink kind="account" id={vasp.address}>{vasp.address}</ExplorerLink>
        </Row>
        <Row label="Jurisdiction">{vasp.jurisdiction}</Row>
        <Row label="Registered">{new Date(vasp.addedAt * 1000).toLocaleString()}</Row>
        <Row label="Registration expires">
          {expiry.kind === 'none' && 'No expiry'}
          {expiry.kind === 'expired' && <span className="text-red-600 font-semibold">Expired</span>}
          {expiry.kind === 'expiring-soon' && (
            <span className="text-amber-700 font-semibold">
              {new Date(vasp.expiresAt! * 1000).toLocaleString()} · {expiry.daysLeft}d remaining
            </span>
          )}
          {expiry.kind === 'active' && (
            <span className="text-muted-foreground">
              {new Date(vasp.expiresAt! * 1000).toLocaleString()} · {expiry.daysLeft}d remaining
            </span>
          )}
        </Row>
      </div>

      <section className="bg-card border border-border rounded-lg p-6 text-sm space-y-3">
        <div>
          <h2 className="text-lg font-semibold">IVMS101 encryption public key</h2>
          <p className="text-muted-foreground">
            Other VASPs encrypt Travel Rule payloads to this key. It is public; the matching private key stays with
            this VASP and is never requested here.
          </p>
        </div>
        {vasp.publicKey ? (
          <div className="flex flex-wrap items-start gap-3">
            <code className="flex-1 min-w-0 break-all font-mono text-xs bg-muted/50 rounded p-3">{vasp.publicKey}</code>
            <CopyButton value={vasp.publicKey} label="VASP encryption key" />
          </div>
        ) : (
          <p className="text-muted-foreground">No encryption key is registered for this VASP.</p>
        )}

        {isAdmin && (
          <div className="pt-2 border-t border-border space-y-3">
            {!rotating ? (
              <button
                type="button"
                onClick={() => setRotating(true)}
                className="px-3 py-1.5 bg-primary text-primary-foreground rounded text-xs hover:opacity-90"
              >
                Rotate encryption key
              </button>
            ) : (
              <form onSubmit={submitRotation} className="space-y-2">
                <label htmlFor="rotate-key" className="block font-medium">
                  New encryption key (32 bytes, 64 hex characters)
                </label>
                <input
                  id="rotate-key"
                  value={newKey}
                  onChange={e => setNewKey(e.target.value)}
                  placeholder="64 hex characters"
                  className="w-full px-3 py-1.5 border border-border rounded bg-background font-mono text-xs"
                />
                {keyError && <p className="text-red-600 text-xs">{keyError}</p>}
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={!canRotate}
                    className="px-3 py-1.5 bg-primary text-primary-foreground rounded text-xs hover:opacity-90 disabled:opacity-50"
                  >
                    Confirm rotation
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRotating(false)
                      setNewKey('')
                    }}
                    className="px-3 py-1.5 border border-border rounded text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
            <TxStatus pending={tx.pending} error={tx.error} done={tx.done} txHash={tx.txHash} resourceFee={tx.resourceFee} />
          </div>
        )}
      </section>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-3xl mx-auto">{children}</div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
      <div className="text-muted-foreground">{label}</div>
      <div className="sm:col-span-2 break-all">{children}</div>
    </div>
  )
}
