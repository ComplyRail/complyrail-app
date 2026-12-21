# Threat model: Travel Rule escrow

Scope: the Soroban contract in `contracts/complyrail` (VASP registry, thresholds,
escrow, attestations) and the off-chain IVMS101 exchange it anchors. The
dashboard is in scope only where it holds keys or signs transactions.

## Assets

| Asset | Where it lives | Why it matters |
| --- | --- | --- |
| Escrowed tokens | Contract address, per `Payment.asset` | Funds in flight between VASPs |
| VASP registry | `DataKey::Vasp`, `VaspAt`, `VaspCount` | Who may submit, release and reclaim |
| Thresholds | `DataKey::Threshold`, `ThresholdHistory` | Decides which payments need an attestation |
| Admin / threshold-admin keys | `DataKey::Admin`, `DataKey::ThresholdAdmin` | Control registry, pause, TTL, caps |
| IVMS101 payloads | Off-chain only | Personal data; never on the ledger |
| Attestation hashes | `Payment.attestation_hash`, `att_sub` event | Binds the off-chain payload to the payment |
| VASP encryption keys | `VaspEntry.public_key` (public half) | Confidentiality of the off-chain payload |

## Actors

| Actor | Trust level | Capabilities |
| --- | --- | --- |
| Originating VASP | Semi-trusted | `submit_payment`, `submit_attestation`, `amend_attestation`, `reclaim_expired` |
| Beneficiary VASP | Semi-trusted | `acknowledge_attestation`, `query_payment`, `release_payment`, `reject_payment` |
| Admin | Trusted, single key | Registry writes, `set_paused`, `set_payment_ttl`, caps, min amount, asset allowlist, admin override on release/reject |
| Threshold admin | Trusted, separate key | `set_threshold`, `remove_threshold` |
| Beneficiary (end user) | Untrusted | Receives released funds; address is public |
| Ledger observer | Untrusted | Reads all storage and events |
| Stellar network / token contract | Trusted infrastructure | Provides time, ordering, token transfers |

## Trust assumptions

1. `admin` and `threshold_admin` are different keys and are not compromised.
   The constructor takes both; nothing on-chain enforces the separation.
2. The admin is honest-but-accountable: every admin action emits an event
   (`vasp_reg`, `vasp_upd`, `thr_set`, `pause_set`, `ttl_set`, ...).
3. Ledger time is monotonic and roughly correct; `expires_at` comparisons rely
   on `env.ledger().timestamp()`.
4. The asset contract behaves like a standard SEP-41 token. Fee-on-transfer and
   rebasing tokens are rejected by the balance-delta check in `submit_payment`.
5. Each VASP controls its own signing key and its X25519 private key; the
   dashboard never stores the private key.
6. Off-chain delivery of the IVMS101 payload is out of band (TRP or an encrypted
   channel) and is not guaranteed by the contract.
7. Soroban storage TTLs are extended as documented in `contracts/README.md`, so
   a held payment is not archived before its reclaim window opens.

## Attack paths and mitigations

| # | Risk | Attack path | Mitigation | Status |
| --- | --- | --- | --- | --- |
| R1 | Admin key compromise | Attacker registers a rogue VASP, lowers thresholds, pauses the contract, or releases escrowed funds to themselves | Separate `threshold_admin` key so one key cannot both admit a VASP and lower its threshold; two-step `propose_admin` / `accept_admin` handover; `set_paused` blocks new payments and releases but never `reject_payment` / `reclaim_expired`; every admin write emits an event | Existing |
| R2 | Threshold admin key compromise | Attacker sets every threshold to `0`, so no payment needs an attestation | Threshold admin cannot register VASPs; `thr_set` events and `threshold_history` make the change auditable; `set_threshold` rejects values above `i64::MAX` | Existing |
| R3 | Rogue VASP admission | Admin registers an attacker-controlled VASP that then submits or releases payments | `register_vasp` is admin-only; `Revoked` is final; `set_vasp_status` requires a reason; `require_active_vasp` is re-checked at release time | Existing |
| R4 | Suspended/expired VASP still settling | A VASP is suspended or its `expires_at` passes while a payment is pending, and it still releases or reclaims | `release_payment` re-checks `require_active_vasp` on the beneficiary; `vasp_is_active` treats expired as inactive; `reclaim_expired` stays available to the originator so funds are never stuck | Existing |
| R5 | Attestation bypass | Beneficiary releases a payment above threshold without an attestation | `release_payment` returns `AttestationRequired` when `requires_attestation` and `attestation_hash` is `None`; beneficiary release also requires `acknowledged_at` | Existing |
| R6 | Attestation substitution | Originator attests hash A, sends payload B off-chain | Beneficiary recomputes `sha256(payload)` and compares with the on-chain hash (`docs/ivms-encryption.md`); `acknowledge_attestation` records that the check happened; `amend_attestation` is blocked once acknowledged | Existing |
| R7 | Silent attestation change | Originator swaps the attested hash after the beneficiary has checked it | `amend_attestation` returns `AlreadyAcknowledged`; every amendment emits `att_amended` with old and new hash | Existing |
| R8 | Payment expiry race | Beneficiary releases at the same ledger the originator reclaims | Windows never overlap: `now < expires_at` allows release, `now >= expires_at` allows reclaim only; the boundary is inclusive for reclaim | Existing |
| R9 | Funds stuck in escrow | Beneficiary never releases or rejects, or the contract is paused | `reclaim_expired` after `expires_at`; `reject_payment` and `reclaim_expired` are not blocked by `set_paused`; payment TTL is capped and `expires_at` cannot overflow | Existing |
| R10 | Escrow accounting drift | Fee-on-transfer token delivers less than `amount`, so the contract owes more than it holds | `submit_payment` measures the balance delta and returns `ReceivedAmountMismatch`; the whole call reverts | Existing |
| R11 | Exposure / open-payment exhaustion | A VASP floods the escrow with held payments to lock liquidity or grief the queue | `set_exposure_cap` per `(vasp, asset)` returns `ExposureCapExceeded`; `set_max_open_per_vasp` returns `OpenLimitReached`; `set_min_amount` rejects dust | Existing |
| R12 | Unlisted asset | A VASP escrows a malicious or worthless token | `set_asset_allowed` allowlist; `submit_payment` returns `AssetNotAllowed` when the asset is not allowed | Existing |
| R13 | Self-payment loop | A VASP submits a payment to itself to inflate counts or move funds | `submit_payment` returns `SameVasp` | Existing |
| R14 | Storage archival | An untouched pending payment is archived before the originator can reclaim it | Every payment load/write and instance write extends TTL to `payment_ttl` + 30 days, capped by the network maximum | Existing |
| R15 | Metadata leak | Anyone reads amounts, VASP addresses, beneficiary addresses, thresholds and rejection reasons from storage and events | Documented in `docs/privacy.md`; no personal data on-chain; only hashes of IVMS101 payloads and evidence documents are stored | Existing (accepted) |
| R16 | Off-chain payload interception | An observer reads the IVMS101 payload in transit | `x25519-hkdf-sha256-aes256gcm` sealed box to the beneficiary VASP's registered key, fresh ephemeral key and nonce per payload, hash binding to the on-chain attestation (`docs/ivms-encryption.md`) | Existing |
| R17 | Encryption key rotation gap | A VASP rotates its key while payloads are in flight, so the beneficiary cannot decrypt | `rotate_vasp_key` emits hashes of old and new keys; payments already in flight keep the key they were encrypted to; the old private key must be retained until those payments settle | Existing (operational) |
| R18 | Event log loss | Soroban RPC keeps only about 7 days of events, so the audit trail disappears | Persistent event indexer (`lib/audit-indexer.ts`) | Planned |
| R19 | Off-chain exchange not standardised | No TRP / encrypted channel is implemented, so payload delivery depends on manual exchange | Off-chain IVMS101 exchange between VASPs (TRP / encrypted channel) | Planned |
| R20 | Unreviewed contract | An unknown bug in the contract or its dependencies | Independent security review before any mainnet use | Planned |
| R21 | Admin key loss | The admin key is lost, so the registry can no longer be maintained | Two-step handover (`propose_admin` / `accept_admin`) and `cancel_admin_proposal`; operational key custody is out of scope for the contract | Existing (operational) |
| R22 | Threshold misconfiguration | A jurisdiction has no rule and no `"*"` fallback, so the threshold silently becomes `0` | Fail-closed default: `threshold_for` returns `0` when nothing is configured, so every payment needs an attestation; `threshold_history` records every change | Existing |

## Out of scope

- Legal or regulatory compliance of any VASP.
- The security of the Stellar network, Soroban host, or the asset contracts.
- Custody of VASP signing keys and X25519 private keys.
- The dashboard's own authentication and hosting.

## Review

Re-read this document whenever a new entry point, storage key, or admin
capability is added to `contracts/complyrail/src/lib.rs`, and when a planned
mitigation above ships.
