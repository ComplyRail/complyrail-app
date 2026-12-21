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
import { rotateVaspKey, updateVasp } from '@/lib/contract'
import { expiryState } from '@/lib/vasp-expiry'
import { VaspStatus } from '@/lib/types'
import { isRegistrableJurisdiction } from '@/lib/config'
import { FIELD_LIMITS, lengthError } from '@/lib/limits'

export function VaspDetail({ address }: { address: string }) {
  const { vasp, loading, error, reload } = useVasp(address)
  const clock = useLedgerClock()
  const { address: walletAddress } = useWallet()
  const { role } = useRole(walletAddress)
  const tx = useTx()
  const [rotating, setRotating] = useState(false)
  const [newKey, setNewKey] = useState('')
  const [editing, setEditing] = useState(false)
  const [editName, setEditName] = useState('')
  const [editJurisdiction, setEditJurisdiction] = useState('')
  const isAdmin = role === 'admin'
  const keyError = newKey ? vaspKeyError(newKey.trim()) : null
  const canRotate = !!newKey.trim() && !keyError && !tx.pending

  const trimmedName = editName.trim()
  const trimmedJurisdiction = editJurisdiction.trim()
  const editError =
    lengthError('Legal name', trimmedName, FIELD_LIMITS.name) ??
    lengthError('Jurisdiction', trimmedJurisdiction, FIELD_LIMITS.jurisdiction) ??
    (!trimmedName
      ? 'Legal name is required'
      : !isRegistrableJurisdiction(trimmedJurisdiction)
        ? 'Jurisdiction cannot be "*" — choose a real jurisdiction'
        : null)
  const canSaveEdit = !editError && !tx.pending

  const startEditing = () => {
    setEditName(vasp?.name ?? '')
    setEditJurisdiction(vasp?.jurisdiction ?? '')
    setEditing(true)
  }

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSaveEdit) return
    const ok = await tx.run(`Updated metadata for ${vasp?.name ?? formatAddress(address)}`, s =>
      updateVasp(s, address, trimmedName, trimmedJurisdiction).then(() => true),
    )
    if (ok) {
      setEditing(false)
      reload()
    }
  }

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

  if (error) {
    return (
      <Shell>
        <p role="alert" className="text-center text-red-600">Unable to load VASP {formatAddress(address)}: {error}</p>
      </Shell>
    )
  }

  if (!vasp) {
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
        {isAdmin && (
          <div className="pt-2 border-t border-border space-y-3">
            {!editing ? (
              <button
                type="button"
                onClick={startEditing}
                className="px-3 py-1.5 bg-primary text-primary-foreground rounded text-xs hover:opacity-90"
              >
                Edit metadata
              </button>
            ) : (
              <form onSubmit={submitEdit} className="space-y-2">
                <div>
                  <label htmlFor="edit-name" className="block font-medium">
                    Legal name
                  </label>
                  <input
                    id="edit-name"
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    maxLength={FIELD_LIMITS.name}
                    className="w-full px-3 py-1.5 border border-border rounded bg-background text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="edit-jurisdiction" className="block font-medium">
                    Jurisdiction
                  </label>
                  <input
                    id="edit-jurisdiction"
                    value={editJurisdiction}
                    onChange={e => setEditJurisdiction(e.target.value)}
                    maxLength={FIELD_LIMITS.jurisdiction}
                    className="w-full px-3 py-1.5 border border-border rounded bg-background text-xs"
                  />
                  <p className="text-muted-foreground text-xs">
                    Changing jurisdiction affects only new payments — payments already submitted keep the jurisdiction
                    they were submitted under.
                  </p>
                </div>
                {editError && <p className="text-red-600 text-xs">{editError}</p>}
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={!canSaveEdit}
                    className="px-3 py-1.5 bg-primary text-primary-foreground rounded text-xs hover:opacity-90 disabled:opacity-50"
                  >
                    Save changes
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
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

      <section className="bg-card border border-border rounded-lg p-6 mb-6 text-sm space-y-2">
        <h2 className="text-lg font-semibold">Metadata updates</h2>
        <p className="text-muted-foreground">
          {vasp.status === VaspStatus.Revoked
            ? 'This VASP is revoked. Revocation is final, so its name and jurisdiction are frozen and can no longer be updated.'
            : 'Name and jurisdiction can be updated by the admin while this VASP is active or suspended. A revoked VASP’s metadata is frozen.'}
        </p>
      </section>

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
