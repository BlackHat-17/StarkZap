# Implementation Plan: GlobePay

## Overview

Incremental implementation following priority order: Ledger + API → Device Signing → Starknet Contract → Merkle Engine → UI → Tax + Breakdown. Each task builds on the previous, ending with full integration. All code lives in a monorepo with `backend/`, `mobile/`, and `contracts/` packages.

## Tasks

- [x] 1. Scaffold monorepo and project structure
  - Create root `package.json` with workspaces: `backend`, `mobile`, `contracts`
  - Initialize `backend/` as a Node.js + Express + TypeScript project with `tsconfig.json`, `package.json`, and `src/` directory
  - Initialize `contracts/` as a Scarb project with `Scarb.toml`
  - Initialize `mobile/` as a React Native project skeleton
  - Add `jest` and `fast-check` to `backend/` dev dependencies
  - _Requirements: 1.3, 7, 8, 13_

- [x] 2. PostgreSQL schema and database layer
  - [x] 2.1 Write and apply database migrations
    - Create `backend/src/db/migrations/001_initial.sql` with all five tables: `users`, `devices`, `ledger_transactions`, `ledger_entries`, `merkle_batches`
    - Include `claimed_by` and `claimed_at` columns on `ledger_transactions`
    - Include `tx_commitment TEXT UNIQUE` and `batch_id BIGINT` on `ledger_transactions`
    - Add partial unique indexes `one_debit_per_tx` and `one_credit_per_tx` on `ledger_entries`
    - _Requirements: 8.1, 8.2, 10.5, 13.5_
  - [x] 2.2 Create database client module
    - Create `backend/src/db/client.ts` wrapping `pg` Pool with typed query helpers
    - Export `query`, `getClient` (for transactions), and `withTransaction` helpers
    - _Requirements: 8.3_

- [x] 3. Ledger service — append-only double-entry writes
  - [x] 3.1 Implement `LedgerService` with atomic write
    - Create `backend/src/services/ledger.service.ts`
    - Implement `createTransaction(params)`: opens `BEGIN`, inserts `ledger_transactions` row with `status='pending'`, inserts debit `ledger_entry` for sender, inserts credit `ledger_entry` for receiver, then `COMMIT`
    - Implement `commitTransaction(tx_id)`: updates status from `'pending'` to `'committed'`
    - Implement `rollbackTransaction(tx_id)`: updates status to `'rolled_back'`
    - Enforce no UPDATE/DELETE on entries (rely on DB constraints; throw if attempted)
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_
  - [x] 3.2 Write property test for ledger double-entry invariant
    - **Property 1: For every committed transaction, exactly one debit entry and one credit entry exist with equal amounts**
    - **Validates: Requirements 8.3, 8.4**
    - Use `fast-check` in `backend/src/services/__tests__/ledger.property.test.ts`
  - [x] 3.3 Implement `BalanceService`
    - Create `backend/src/services/balance.service.ts`
    - Implement `getBalance(user_id)`: executes the `SUM(CASE WHEN type='credit' THEN amount ELSE -amount END)` query over committed entries only
    - _Requirements: 9.1, 9.2, 9.3_
  - [x] 3.4 Write property test for balance derivation
    - **Property 2: Balance equals sum of credits minus sum of debits across all committed entries for a user**
    - **Validates: Requirements 9.1, 9.3**

- [x] 4. Checkpoint — ledger and balance tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Auth API (mock OTP)
  - [x] 5.1 Implement OTP request and verify endpoints
    - Create `backend/src/routes/auth.router.ts`
    - `POST /auth/request-otp`: accepts `{ phone }`, stores a mock OTP (e.g., `"123456"`) in memory/cache, returns `{ message: "OTP sent" }`
    - `POST /auth/verify-otp`: accepts `{ phone, otp }`, validates against stored mock OTP, returns a signed JWT session token on success or HTTP 401 on failure
    - _Requirements: 1.1, 1.2, 1.3_
  - [x] 5.2 Write unit tests for auth endpoints
    - Test valid OTP returns JWT, invalid OTP returns 401
    - _Requirements: 1.1, 1.2_

- [x] 6. Device registration API
  - [x] 6.1 Implement `POST /devices/register`
    - Create `backend/src/routes/devices.router.ts`
    - Accept `{ device_id, user_id, public_key }`; insert into `devices` table with `nonce=0`, `chain_nonce=0`
    - If `device_id` already exists, return existing record (idempotent)
    - _Requirements: 2.1, 2.3, 2.4, 18.1_
  - [x] 6.2 Write unit tests for device registration
    - Test first registration inserts row, second registration returns existing row
    - _Requirements: 2.4, 18.1_

- [x] 7. Device signing module (backend verification side)
  - [x] 7.1 Implement `CryptoService` — TX_Commitment and signature verification
    - Create `backend/src/services/crypto.service.ts`
    - Implement `computeCommitment(fields)`: SHA-256 of `tx_id || sender_id || receiver_id || amount || nonce || device_id || timestamp || chain_id` (concatenated as UTF-8 strings)
    - Implement `verifySignature(commitment, signature, publicKey)`: ECDSA secp256k1 verification using `noble/curves` or `elliptic`
    - _Requirements: 3.1, 3.2, 3.3, 7.1_
  - [x] 7.2 Write property test for commitment determinism
    - **Property 3: computeCommitment is pure — same inputs always produce the same SHA-256 output**
    - **Validates: Requirements 3.1**
  - [x] 7.3 Write property test for signature round-trip
    - **Property 4: A signature produced by signing a commitment with a private key always verifies against the corresponding public key**
    - **Validates: Requirements 3.2, 7.1**

- [x] 8. Risk engine
  - [x] 8.1 Implement `RiskEngine`
    - Create `backend/src/services/risk.service.ts`
    - Implement `evaluate(device_id, amount)`: checks velocity (count of transactions from `device_id` in the last 1 second from `ledger_transactions`) and amount against configurable thresholds (env vars `RISK_MAX_VELOCITY`, `RISK_MAX_AMOUNT`)
    - Return `"allow"` or `"hold"`
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5_
  - [x] 8.2 Write property test for risk engine thresholds
    - **Property 5: Any amount strictly above RISK_MAX_AMOUNT always returns "hold"**
    - **Property 6: Any amount at or below RISK_MAX_AMOUNT with velocity=0 always returns "allow"**
    - **Validates: Requirements 11.3, 11.4, 11.5**

- [x] 9. Send Payment API (`POST /send`)
  - [x] 9.1 Implement `POST /send` handler
    - Create `backend/src/routes/send.router.ts`
    - Pipeline: verify signature (→ 401 on fail), validate device ownership, validate nonce (→ 409 on mismatch), validate timestamp ±5 min (→ 400), validate chain_id, idempotency check on `tx_commitment` (→ 409 if duplicate), invoke `RiskEngine` (→ 422 on hold)
    - On pass: call `LedgerService.createTransaction`, increment `devices.nonce`, return HTTP 200 `{ tx_id }`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 18.2_
  - [x] 9.2 Write unit tests for send endpoint
    - Test each rejection path (bad sig → 401, bad nonce → 409, risk hold → 422)
    - Test happy path returns 200 with tx_id and increments nonce
    - _Requirements: 7.1–7.8_
  - [x] 9.3 Write property test for nonce monotonicity
    - **Property 7: After a successful POST /send, the device nonce is exactly previous_nonce + 1**
    - **Validates: Requirements 3.4, 7.8, 18.1, 18.2**

- [x] 10. Balance API (`GET /balance/:user_id`)
  - Implement `GET /balance/:user_id` route in `backend/src/routes/balance.router.ts`
  - Call `BalanceService.getBalance(user_id)`, return `{ user_id, balance_inr }`
  - _Requirements: 9.1, 9.2, 9.3_

- [x] 11. Checkpoint — core API tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Tax engine (India LRS/TCS)
  - [x] 12.1 Implement `TaxEngine`
    - Create `backend/src/services/tax.service.ts`
    - Implement `computeTCS({ pan, yearly_remittance, amount, purpose })`:
      - If `yearly_remittance + amount <= 700000` → `{ type: "TCS", rate: 0, amount: 0 }`
      - Determine taxable portion (full `amount` if already above threshold, else `amount - (700000 - yearly_remittance)`)
      - Apply rate: `education_loan` → 0.5%, `education`/`medical` → 5%, others → 20%
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8_
  - [x] 12.2 Write property test for TCS threshold boundary
    - **Property 8: When yearly_remittance + amount <= 700000, tax.amount is always 0**
    - **Property 9: When yearly_remittance >= 700000, tax.amount equals amount × rate for the given purpose**
    - **Property 10: TCS is only applied to the portion of amount exceeding the LRS threshold**
    - **Validates: Requirements 6.2, 6.3, 6.4**
  - [x] 12.3 Write property test for TCS rate selection
    - **Property 11: Purpose "education_loan" always yields rate 0.5%; "education"/"medical" always yield 5%; all other purposes always yield 20%**
    - **Validates: Requirements 6.5, 6.6, 6.7**

- [x] 13. FX and fees engine
  - [x] 13.1 Implement `FXService`
    - Create `backend/src/services/fx.service.ts`
    - Implement `computeBreakdown({ amount, yearly_remittance, purpose, pan })`:
      - `usd_amount = amount / 83`
      - `platform_fee = amount * 0.01`
      - `fx_fee = amount * 0.007`
      - `tax = TaxEngine.computeTCS(...)`
      - `total_payable = amount + platform_fee + fx_fee + tax.amount`
      - Return full breakdown object
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_
  - [x] 13.2 Write property test for breakdown arithmetic
    - **Property 12: total_payable always equals amount + platform_fee + fx_fee + tax.amount**
    - **Property 13: platform_fee is always exactly 1% of amount; fx_fee is always exactly 0.7% of amount**
    - **Validates: Requirements 5.2, 5.3, 5.5**

- [x] 14. Breakdown API (`GET /breakdown`)
  - Implement `GET /breakdown` route in `backend/src/routes/breakdown.router.ts`
  - Accept query params `amount`, `country`, `pan`, `yearly_remittance`, `purpose`
  - Call `FXService.computeBreakdown`, return full breakdown JSON
  - _Requirements: 4.1, 4.2, 5.1–5.5, 6.1–6.8_

- [x] 15. Recovery job
  - [x] 15.1 Implement `RecoveryJob`
    - Create `backend/src/jobs/recovery.job.ts`
    - On each tick: run `UPDATE ledger_transactions SET claimed_by=$worker_id, claimed_at=NOW() WHERE status='pending' AND (claimed_at IS NULL OR claimed_at < NOW() - INTERVAL '30 seconds') RETURNING *`
    - For each claimed row: if both entries exist → call `LedgerService.commitTransaction`; else if retry count exceeds threshold → call `LedgerService.rollbackTransaction`
    - Export `startRecoveryJob(intervalMs)` that uses `setInterval`
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_
  - [x] 15.2 Write unit tests for recovery job locking
    - Test that two concurrent workers do not double-claim the same transaction (simulate with two calls and assert only one gets the row)
    - _Requirements: 10.2_

- [x] 16. Checkpoint — tax, FX, recovery tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 17. Cairo 1 MerkleAnchor contract
  - [x] 17.1 Implement `MerkleAnchor` contract
    - Create `contracts/src/merkle_anchor.cairo`
    - Implement storage: `roots: LegacyMap<u64, felt252>`, `latest_batch_id: u64`
    - Implement `commit_root(batch_id: u64, root: felt252)`: guard against overwrite (assert `self.roots.read(batch_id) == 0`), write root, update `latest_batch_id`
    - Implement `get_root(batch_id: u64) -> felt252`: read and return stored root
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5_
  - [x] 17.2 Write parameterized Cairo tests for MerkleAnchor
    - Test `commit_root` stores root and updates `latest_batch_id`
    - Test idempotency guard: second `commit_root` with same `batch_id` panics
    - Test `get_root` returns 0 for unknown batch_id
    - _Requirements: 13.1, 13.2, 13.3, 13.4_

- [x] 18. Paymaster client
  - [x] 18.1 Implement `PaymasterClient`
    - Create `backend/src/services/paymaster.client.ts`
    - In mock mode (`PAYMASTER_MODE=mock`): log the call and return a fake tx hash
    - In production mode: call configured `PAYMASTER_URL` (Starkzap/Argent) with the Starknet invoke payload and return the real tx hash
    - Export `submitWithPaymaster(contractAddress, calldata)`
    - _Requirements: 14.1, 14.2, 14.3_

- [x] 19. Merkle engine (cron job)
  - [x] 19.1 Implement `MerkleEngine`
    - Create `backend/src/jobs/merkle.job.ts`
    - Fetch all committed `ledger_transactions` where `batch_id IS NULL`
    - For each tx, compute leaf as `SHA256(tx_commitment)`
    - Build binary Merkle tree (pad to next power of 2 with zero hashes)
    - Store `batch_id` (auto-increment from `merkle_batches`) and `merkle_root` in `merkle_batches`; update `batch_id` on each `ledger_transactions` row
    - Call `PaymasterClient.submitWithPaymaster` with the `commit_root` calldata
    - Export `startMerkleJob(intervalMs)`
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5_
  - [x] 19.2 Write property test for Merkle tree construction
    - **Property 14: The Merkle root of a single-leaf tree equals SHA256(leaf)**
    - **Property 15: Adding a transaction to a batch changes the Merkle root**
    - **Validates: Requirements 12.2, 12.3**

- [x] 20. Proof generator (`GET /proof/:tx_id`)
  - [x] 20.1 Implement `ProofGenerator` and route
    - Create `backend/src/services/proof.service.ts`
    - Implement `getProof(tx_id)`: look up `tx_commitment` and `batch_id`; if no `batch_id`, return `{ anchored: false }`; else rebuild sibling path from stored batch leaves and return `{ anchored: true, tx_commitment, batch_id, proof: [...sibling_hashes], root }`
    - Create `backend/src/routes/proof.router.ts` exposing `GET /proof/:tx_id`
    - _Requirements: 15.1, 15.2, 15.3_
  - [x] 20.2 Write property test for proof verification
    - **Property 16: A proof returned by getProof always verifies against the stored Merkle root**
    - **Validates: Requirements 15.1, 15.3**

- [x] 21. Checkpoint — Merkle, proof, and contract tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 22. Wire backend routes into Express app
  - Create `backend/src/app.ts`: mount all routers (`auth`, `devices`, `send`, `balance`, `breakdown`, `proof`) on the Express app
  - Create `backend/src/index.ts`: start server, call `startRecoveryJob` and `startMerkleJob`
  - Add JWT auth middleware to protected routes (`/send`, `/balance`, `/breakdown`, `/proof`)
  - _Requirements: 1.1, 7, 9, 12, 15_

- [x] 23. Mobile app — device signing module
  - [x] 23.1 Implement keypair generation and secure storage
    - Create `mobile/src/crypto/keystore.ts`
    - On first call to `getOrCreateKeypair(device_id)`: generate ECDSA secp256k1 keypair using `noble/curves`, persist private key in `AsyncStorage` (simulated secure store), return `{ publicKey, privateKey }`
    - On subsequent calls: load and return existing keypair
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - [x] 23.2 Implement TX_Commitment computation and signing
    - Create `mobile/src/crypto/signer.ts`
    - Implement `computeCommitment(fields)`: SHA-256 of concatenated fields (mirrors backend)
    - Implement `signCommitment(commitment, privateKey)`: ECDSA sign, return hex signature
    - Implement `requireBiometricOrPIN()`: call `react-native-biometrics` or fall back to PIN prompt simulation
    - _Requirements: 3.1, 3.2, 3.3, 3.5_

- [x] 24. Mobile app — screens and navigation
  - [x] 24.1 Implement Login screen
    - Create `mobile/src/screens/LoginScreen.tsx`
    - Phone input → call `POST /auth/request-otp`; OTP input → call `POST /auth/verify-otp`; on success store JWT and navigate to Home
    - Display error message on invalid/expired OTP
    - _Requirements: 1.1, 1.2_
  - [x] 24.2 Implement QR Scanner screen
    - Create `mobile/src/screens/QRScannerScreen.tsx`
    - Use `react-native-camera` or mock; parse QR data to extract `receiver_id` and optional `amount`; navigate to Payment screen with pre-filled values
    - Display error if QR data is malformed
    - _Requirements: 16.1, 16.2, 16.3_
  - [x] 24.3 Implement Payment screen with breakdown
    - Create `mobile/src/screens/PaymentScreen.tsx`
    - Amount + destination input → call `GET /breakdown` and display all fields (`amount_inr`, `usd_amount`, `fx_rate`, `platform_fee`, `fx_fee`, `tax`, `total_payable`)
    - Re-fetch breakdown on amount/destination change
    - On confirm: call `requireBiometricOrPIN`, compute commitment, sign, call `POST /send`
    - _Requirements: 3.5, 4.1, 4.2, 4.3, 4.4_
  - [x] 24.4 Implement Success/Error screen
    - Create `mobile/src/screens/ResultScreen.tsx`
    - On success: display `tx_id`, amount, receiver, status "pending"
    - On error: display descriptive message mapped from HTTP status (401 → signature failure, 409 → nonce mismatch, 422 → risk hold)
    - _Requirements: 17.1, 17.2, 17.3_

- [x] 25. Final checkpoint — full integration
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation at each priority boundary
- Property tests use `fast-check` (backend) and parameterized Cairo tests (contracts)
- Unit tests validate specific examples and edge cases
- The `PAYMASTER_MODE=mock` env var keeps Starknet calls safe during development
