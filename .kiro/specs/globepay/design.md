Design Document: GlobePay (Final Version)

---

Overview

GlobePay is a production-grade global payments system enabling P2P payments and cross-border remittances (INR → USD).

The system guarantees:

1. Cryptographic non-repudiation
   Every transaction is signed by the user’s device. The backend cannot forge transactions.

2. Tamper-evident ledger
   All financial movements are stored in an append-only double-entry ledger.

3. On-chain auditability
   Transactions are batched into Merkle trees and anchored on Starknet.

---

Tech Stack

- Backend: Node.js + Express
- Database: PostgreSQL
- Mobile: React Native
- Blockchain: Starknet (Cairo 1)
- Signing: ECDSA secp256k1

---

Architecture

graph TB

Mobile --> API --> Ledger --> Merkle --> Starknet

Signer --> API
API --> RiskEngine
API --> TaxEngine
API --> Ledger

Ledger --> DB
Merkle --> DB
Merkle --> Starknet
Proof --> DB

---

Core Design Decisions

1. Event-Sourced Ledger

- No balance column
- Balance = Σ(credits - debits)
- Eliminates inconsistency bugs

---

2. Device-Level Security

- Each device has:
  - unique keypair
  - independent nonce
- Backend cannot generate transactions

---

3. Separation of Nonces

Type| Purpose
device_nonce| replay protection
chain_nonce| Starknet tx

---

4. Async Blockchain Anchoring

- Payments are instant (off-chain)
- Blockchain anchoring is batched

---

Cryptographic Model (Final)

Payload Definition

tx_payload = SHA256(
  tx_id ||
  sender_id ||
  receiver_id ||
  amount ||
  device_id ||
  nonce ||
  timestamp ||
  chain_id
)

Signature

signature = SIGN(tx_payload, device_private_key)
tx_commitment = tx_payload

---

API Endpoints

Auth

POST /auth/request-otp
POST /auth/verify-otp

---

Device Registration

POST /devices/register

---

Breakdown

GET /breakdown

Returns:

- FX conversion
- platform fee
- FX fee
- TCS tax
- total payable

---

Send Payment

POST /send

---

Send Flow (FINAL)

1. Verify signature(tx_payload)
2. Validate device ownership
3. Validate nonce
4. Validate timestamp (±5 min)
5. Validate chain_id
6. Idempotency check (tx_id unique)
7. Risk check

BEGIN TRANSACTION
  insert ledger_transaction (pending)
  insert debit entry
  insert credit entry
COMMIT

increment device nonce

---

Database Schema (Final)

Users

CREATE TABLE users (
  user_id UUID PRIMARY KEY,
  phone TEXT UNIQUE,
  pan TEXT
);

---

Devices

CREATE TABLE devices (
  device_id TEXT PRIMARY KEY,
  user_id UUID,
  public_key TEXT,
  nonce BIGINT DEFAULT 0,
  chain_nonce BIGINT DEFAULT 0
);

---

Ledger Transactions

CREATE TABLE ledger_transactions (
  tx_id UUID PRIMARY KEY,
  sender_id UUID,
  receiver_id UUID,
  amount NUMERIC,
  status TEXT CHECK (status IN ('pending','committed','rolled_back')),
  tx_commitment TEXT UNIQUE,
  batch_id BIGINT,
  claimed_by TEXT,
  claimed_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

---

Ledger Entries

CREATE TABLE ledger_entries (
  entry_id UUID PRIMARY KEY,
  tx_id UUID,
  user_id UUID,
  type TEXT CHECK (type IN ('debit','credit')),
  amount NUMERIC,
  device_id TEXT,
  nonce BIGINT,
  signature TEXT
);

---

Double Entry Enforcement

CREATE UNIQUE INDEX one_debit_per_tx
ON ledger_entries(tx_id)
WHERE type='debit';

CREATE UNIQUE INDEX one_credit_per_tx
ON ledger_entries(tx_id)
WHERE type='credit';

---

Merkle Batches

CREATE TABLE merkle_batches (
  batch_id BIGINT PRIMARY KEY,
  merkle_root TEXT,
  tx_count INT,
  anchored_at TIMESTAMP
);

---

Balance Calculation

SELECT SUM(
  CASE WHEN type='credit' THEN amount ELSE -amount END
)
FROM ledger_entries le
JOIN ledger_transactions lt ON le.tx_id = lt.tx_id
WHERE le.user_id = $1
AND lt.status = 'committed';

---

Recovery Job (Final)

UPDATE ledger_transactions
SET claimed_by = $worker_id,
    claimed_at = NOW()
WHERE status = 'pending'
AND (claimed_at IS NULL OR claimed_at < NOW() - INTERVAL '30 seconds')
RETURNING *;

---

Merkle Engine

Leaf

leaf = SHA256(tx_commitment)

---

Flow

1. Fetch committed transactions
2. Build Merkle tree
3. Store root + batch_id
4. Anchor on Starknet

---

Starknet Contract

#[starknet::contract]
mod MerkleAnchor {
    #[storage]
    struct Storage {
        roots: LegacyMap<u64, felt252>,
        latest_batch_id: u64,
    }

    #[external(v0)]
    fn commit_root(ref self: ContractState, batch_id: u64, root: felt252) {
        self.roots.write(batch_id, root);
        self.latest_batch_id.write(batch_id);
    }
}

---

Proof System

GET /proof/:tx_id

Returns:

- tx_commitment
- batch_id
- Merkle proof
- root

---

Tax Engine (India - LRS)

Rules

- Threshold: ₹7,00,000/year per PAN
- Rates:
  - 0.5% → education loan
  - 5% → education / medical
  - 20% → others

---

Logic

- Apply tax only above threshold
- Split transaction if needed

---

Risk Engine

- Velocity checks
- Amount limits

---

Security Guarantees

- Backend cannot forge transactions
- Replay protection via nonce
- Append-only ledger
- Double-entry enforced
- Merkle proof verification
- On-chain auditability

---

Final System Guarantees

Property| Status
Non-repudiation| ✅
Integrity| ✅
Verifiability| ✅
Consistency| ✅
Fault tolerance| ✅

---

Final Statement

GlobePay ensures that:

«Every transaction is device-signed, immutably recorded, and cryptographically verifiable both off-chain and on-chain.»