# Withdrawing a `Queried` payment

Issue #202. Question: may the originating VASP withdraw (cancel) a payment that
the beneficiary VASP has moved to `Queried`?

## Options

### A. Allow withdrawal while `Queried` (chosen)

`cancel_payment` accepts `Pending` and `Queried` (via `require_open`), refunds
the escrow to the originator immediately and emits `pay_canc`. A payment that
already carries an attestation is still refused with `AlreadyAttested`.

- A query is a request for information, not a commitment. If the originator
  cannot or will not supply it, the funds should not sit in escrow until
  `expires_at`; the beneficiary has already said it will not release.
- The originator already has an unconditional exit after `expires_at`
  (`reclaim_expired`). Allowing it earlier only removes dead time, and the
  beneficiary loses nothing: it cannot release a queried payment anyway.
- No new state or error code is needed: `Cancelled` and `pay_canc` already
  exist, and `settle` already frees the exposure and the open-payment slot.
- Risk: the originator can abandon a payment mid-query. That is acceptable —
  the alternative is an escrow nobody can settle until expiry, and the
  beneficiary can still reject (refund) at any time.

### B. Document the current behaviour (rejected)

Keep `cancel_payment` limited to `Pending` and document that a queried payment
can only be amended, rejected by the beneficiary, or reclaimed after expiry.

- Simplest diff, but it leaves the originator with no way out of a query it
  cannot answer, and forces a wait of up to `payment_ttl` (7 days by default)
  for funds that both parties already agree will not be released.
- It also makes `Queried` strictly worse for the originator than `Pending`
  with no corresponding protection for the beneficiary.

## Decision

Option A. `cancel_payment` uses `require_open` instead of `require_pending`,
so `Pending` and `Queried` are both cancellable; the attestation check is
unchanged. Tests: `cancel_queried_payment_refunds_originator` and
`cancel_queried_payment_after_attestation_is_rejected` in
`contracts/complyrail/src/test.rs`. Behaviour is documented in
`contracts/README.md`.
