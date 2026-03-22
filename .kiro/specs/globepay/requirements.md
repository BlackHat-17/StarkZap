# Requirements Document

## Introduction

GlobePay is a production-grade global payments MVP that enables instant peer-to-peer (P2P) payments and cross-border remittances (INR → USD). The system enforces cryptographic device-based transaction signing so the backend cannot forge transactions. All financial movements are recorded in an append-only double-entry ledger using event sourcing. Transaction commitments are batched into Merkle trees and anchored on Starknet for tamper-evident auditability. Tax obligations follow India's LRS/TCS rules, and gasless transactions are supported via a paymaster integration.

## Glossary

- **GlobePay**: The overall payment system described in this document.
- **Sender**: A registered user initiating a payment.
- **Receiver**: A registered user receiving a payment.
- **Device**: The mobile device registered to a user, identified by a unique `device_id`.
- **Device_Keypair**: An ECDSA secp256k1 public/private key pair generated and stored on the Device.
- **TX_Commitment**: A SHA-256 hash of the concatenated fields: `tx_id || sender_id || receiver_id || amount || nonce || device_id || timestamp || chain_id`.
- **Signature**: An ECDSA signature over the TX_Commitment produced using the Device's private key.
- **Nonce**: A per-device monotonically increasing integer used to prevent replay attacks.
- **Ledger**: The append-only PostgreSQL double-entry accounting store.
- **Ledger_Transaction**: A record in the `ledger_transactions` table representing a payment event.
- **Ledger_Entry**: A record in the `ledger_entries` table representing a single debit or credit line.
- **Balance**: The computed value of Σ credits − Σ debits for a given user across all committed Ledger_Entries.
- **Merkle_Root**: The root hash of a Merkle tree built from a batch of TX_Commitments.
- **Batch**: A set of committed Ledger_Transactions grouped for Merkle anchoring, identified by a `batch_id`.
- **Starknet**: The Layer-2 blockchain network where Merkle_Roots are anchored.
- **MerkleAnchor**: The Cairo 1 smart contract on Starknet that stores Merkle_Roots.
- **Paymaster**: A service that sponsors gas fees on Starknet so users do not pay gas directly.
- **FX_Rate**: The exchange rate between INR and USD (static mock: 1 USD = ₹83).
- **Platform_Fee**: A 1% fee charged by GlobePay on the transaction amount.
- **FX_Fee**: A 0.7% fee charged by the FX partner on the transaction amount.
- **TCS**: Tax Collected at Source under India's Liberalised Remittance Scheme (LRS).
- **LRS_Threshold**: ₹7,00,000 per financial year per user, above which TCS applies.
- **PAN**: Permanent Account Number, the Indian tax identifier used to track yearly remittance.
- **Risk_Engine**: The backend component that evaluates transaction velocity and amount thresholds.
- **Recovery_Job**: A background process that resolves pending Ledger_Transactions.
- **Breakdown**: A structured response showing FX conversion, fees, tax, and total payable before a payment is confirmed.
- **API**: The Node.js/Express backend service exposing HTTP endpoints.
- **Mobile_App**: The React Native application used by Senders and Receivers.
- **Proof_Generator**: The backend component that produces a Merkle inclusion proof for a given transaction.

---

## Requirements

### Requirement 1: User Authentication

**User Story:** As a user, I want to log in to GlobePay on my mobile device, so that I can access my account and initiate payments securely.

#### Acceptance Criteria

1. WHEN a user submits a valid OTP on the Mobile_App, THE Mobile_App SHALL authenticate the user and establish a session.
2. IF a user submits an invalid or expired OTP, THEN THE Mobile_App SHALL display an error message and prompt the user to retry.
3. THE Mobile_App SHALL support mock OTP authentication for development and testing environments.

---

### Requirement 2: Device Keypair Generation and Storage

**User Story:** As a user, I want my device to generate and securely store a cryptographic keypair, so that my transactions can be signed without exposing my private key to the backend.

#### Acceptance Criteria

1. WHEN a user registers a Device for the first time, THE Device SHALL generate an ECDSA secp256k1 keypair unique to that Device.
2. THE Device SHALL store the private key in secure, sandboxed storage (e.g., Keychain on iOS, Keystore on Android, or a simulated secure store in development).
3. THE Device SHALL expose only the public key to the API during registration.
4. IF the Device keypair already exists for a registered Device, THEN THE Device SHALL reuse the existing keypair and SHALL NOT generate a new one.

---

### Requirement 3: Transaction Commitment and Signing

**User Story:** As a user, I want every payment I initiate to be cryptographically signed by my device, so that the backend cannot forge or alter my transactions.

#### Acceptance Criteria

1. WHEN a Sender initiates a payment, THE Mobile_App SHALL compute the TX_Commitment as SHA-256(`tx_id || sender_id || receiver_id || amount || nonce || device_id || timestamp || chain_id`).
2. THE Mobile_App SHALL sign the TX_Commitment using the Device's ECDSA private key to produce a Signature.
3. THE Mobile_App SHALL include the TX_Commitment and Signature in the payment request sent to the API.
4. THE Mobile_App SHALL increment the device-local Nonce by 1 after each successfully submitted transaction.
5. IF biometric or PIN authentication is available on the Device, THEN THE Mobile_App SHALL require biometric or PIN confirmation before signing the TX_Commitment.

---

### Requirement 4: Payment Breakdown Display

**User Story:** As a Sender, I want to see a full cost breakdown before confirming a payment, so that I understand the exact fees, FX conversion, and taxes I will be charged.

#### Acceptance Criteria

1. WHEN a Sender enters an amount and destination country on the payment screen, THE Mobile_App SHALL request a Breakdown from the API before presenting the confirmation screen.
2. THE API SHALL return a Breakdown containing: `amount_inr`, `usd_amount`, `fx_rate`, `platform_fee`, `fx_fee`, `tax` (with `type`, `rate`, and `amount`), and `total_payable`.
3. THE Mobile_App SHALL display all Breakdown fields to the Sender before the Sender confirms the payment.
4. IF the Sender modifies the amount or destination country, THEN THE Mobile_App SHALL request a new Breakdown from the API and refresh the displayed values.

---

### Requirement 5: FX and Fees Calculation

**User Story:** As a Sender, I want the system to calculate FX conversion and fees accurately, so that I know the exact cost of sending money abroad.

#### Acceptance Criteria

1. WHEN the API receives a `/breakdown` request with an `amount` in INR and `country` as the destination, THE API SHALL compute `usd_amount` as `amount / 83` using the static FX_Rate of 1 USD = ₹83.
2. THE API SHALL compute `platform_fee` as 1% of `amount`.
3. THE API SHALL compute `fx_fee` as 0.7% of `amount`.
4. THE API SHALL include `fx_rate` as 83 in the Breakdown response.
5. THE API SHALL compute `total_payable` as `amount + platform_fee + fx_fee + tax.amount`.

---

### Requirement 6: Tax Engine — India LRS/TCS Rules

**User Story:** As a Sender remitting money abroad, I want the system to calculate TCS accurately according to India's LRS rules, so that I remain tax-compliant.

#### Acceptance Criteria

1. WHEN the API computes TCS for a Sender, THE API SHALL accept `PAN`, `yearly_remittance` (cumulative INR remitted in the current financial year), `amount` (INR), and `purpose` as inputs.
2. WHEN `yearly_remittance + amount` is less than or equal to ₹7,00,000, THE API SHALL set `tax.amount` to 0 and `tax.rate` to 0.
3. WHEN `yearly_remittance` is already at or above ₹7,00,000, THE API SHALL apply TCS to the full `amount` at the applicable rate.
4. WHEN `yearly_remittance` is below ₹7,00,000 and `yearly_remittance + amount` exceeds ₹7,00,000, THE API SHALL apply TCS only to the portion of `amount` that exceeds the LRS_Threshold.
5. WHEN `purpose` is "education_loan", THE API SHALL apply a TCS rate of 0.5%.
6. WHEN `purpose` is "education" or "medical", THE API SHALL apply a TCS rate of 5%.
7. WHEN `purpose` is any value other than "education_loan", "education", or "medical", THE API SHALL apply a TCS rate of 20%.
8. THE API SHALL set `tax.type` to "TCS" in all Breakdown responses for cross-border transactions.

---

### Requirement 7: Send Payment API

**User Story:** As a Sender, I want the API to securely process my payment after verifying my device signature and nonce, so that only legitimate transactions are committed to the ledger.

#### Acceptance Criteria

1. WHEN the API receives a `POST /send` request, THE API SHALL verify the Signature against the TX_Commitment using the Sender's registered Device public key.
2. IF the Signature verification fails, THEN THE API SHALL reject the request with an HTTP 401 response and SHALL NOT write any Ledger_Entry.
3. WHEN the API verifies the Signature, THE API SHALL check that the Nonce in the request equals the expected next Nonce for the Device.
4. IF the Nonce is not the expected next value, THEN THE API SHALL reject the request with an HTTP 409 response and SHALL NOT write any Ledger_Entry.
5. WHEN the Signature and Nonce are valid, THE API SHALL invoke the Risk_Engine before writing to the Ledger.
6. IF the Risk_Engine returns "hold", THEN THE API SHALL reject the request with an HTTP 422 response and SHALL NOT write any Ledger_Entry.
7. WHEN the Risk_Engine returns "allow", THE API SHALL create a Ledger_Transaction with status "pending" and write one debit Ledger_Entry for the Sender and one credit Ledger_Entry for the Receiver within a single database transaction.
8. WHEN the Ledger_Transaction and both Ledger_Entries are successfully written, THE API SHALL update the Nonce for the Device and return an HTTP 200 response with the `tx_id`.

---

### Requirement 8: Append-Only Double-Entry Ledger

**User Story:** As a system operator, I want all financial movements recorded in an append-only double-entry ledger, so that the financial history is tamper-evident and auditable.

#### Acceptance Criteria

1. THE Ledger SHALL store Ledger_Transactions in a `ledger_transactions` table with columns: `tx_id`, `sender_id`, `receiver_id`, `amount`, `status` ("pending" or "committed"), `created_at`.
2. THE Ledger SHALL store Ledger_Entries in a `ledger_entries` table with columns: `entry_id`, `tx_id`, `user_id`, `type` ("debit" or "credit"), `amount`, `device_id`, `nonce`, `signature`.
3. WHEN a Ledger_Transaction is created, THE Ledger SHALL insert exactly one debit Ledger_Entry for the Sender and exactly one credit Ledger_Entry for the Receiver within a single atomic database transaction (BEGIN → INSERT debit → INSERT credit → COMMIT).
4. THE Ledger SHALL NOT permit UPDATE or DELETE operations on existing Ledger_Entries.
5. THE Ledger SHALL NOT permit UPDATE or DELETE operations on existing Ledger_Transactions except to transition `status` from "pending" to "committed" or "rolled_back".

---

### Requirement 9: Balance Computation

**User Story:** As a user, I want to query my current balance, so that I know how much I can send.

#### Acceptance Criteria

1. WHEN the API receives a `GET /balance` request for a user, THE API SHALL compute the Balance as the sum of all committed credit Ledger_Entries minus the sum of all committed debit Ledger_Entries for that user.
2. THE API SHALL return the computed Balance in INR.
3. THE API SHALL NOT store a mutable balance field; THE API SHALL always derive Balance from Ledger_Entries.

---

### Requirement 10: Failure Handling and Recovery

**User Story:** As a system operator, I want a recovery job to resolve stuck pending transactions, so that the ledger remains consistent even after partial failures.

#### Acceptance Criteria

1. THE Recovery_Job SHALL periodically scan the `ledger_transactions` table for records with `status = 'pending'`.
2. WHEN the Recovery_Job selects a pending Ledger_Transaction for processing, THE Recovery_Job SHALL atomically set `claimed_by` to the Recovery_Job instance identifier and `claimed_at` to the current timestamp using `UPDATE ... WHERE status='pending' AND claimed_by IS NULL RETURNING *` to prevent double-processing.
3. WHEN a claimed pending Ledger_Transaction can be completed (both Ledger_Entries exist and are valid), THE Recovery_Job SHALL update the Ledger_Transaction status to "committed".
4. WHEN a claimed pending Ledger_Transaction cannot be completed after a configurable retry threshold, THE Recovery_Job SHALL update the Ledger_Transaction status to "rolled_back" and SHALL NOT create any new Ledger_Entries.
5. THE `ledger_transactions` table SHALL include `claimed_by` and `claimed_at` columns to support Recovery_Job coordination.

---

### Requirement 11: Risk Engine

**User Story:** As a system operator, I want a risk engine to evaluate each transaction before it is committed, so that fraudulent or anomalous payments are blocked.

#### Acceptance Criteria

1. WHEN the API invokes the Risk_Engine for a transaction, THE Risk_Engine SHALL evaluate the Sender's transaction velocity (number of transactions per second from the same Device).
2. WHEN the Risk_Engine evaluates a transaction, THE Risk_Engine SHALL evaluate the transaction amount against configurable thresholds.
3. IF the Sender's transaction velocity exceeds the configured threshold, THEN THE Risk_Engine SHALL return "hold".
4. IF the transaction amount exceeds the configured single-transaction limit, THEN THE Risk_Engine SHALL return "hold".
5. WHEN neither velocity nor amount thresholds are exceeded, THE Risk_Engine SHALL return "allow".

---

### Requirement 12: Merkle Engine and Batch Anchoring

**User Story:** As a system operator, I want committed transactions to be batched into Merkle trees and anchored on Starknet, so that the ledger's integrity can be verified on-chain.

#### Acceptance Criteria

1. THE Merkle_Engine SHALL run as a scheduled cron job that periodically fetches all committed Ledger_Transactions not yet assigned to a Batch.
2. WHEN the Merkle_Engine processes a Batch, THE Merkle_Engine SHALL compute a Merkle leaf for each transaction as SHA-256(TX_Commitment).
3. WHEN the Merkle_Engine builds a Merkle tree from the Batch's leaves, THE Merkle_Engine SHALL compute the Merkle_Root as the root hash of the tree.
4. WHEN the Merkle_Root is computed, THE Merkle_Engine SHALL assign a unique `batch_id` to the Batch and store the `batch_id` and Merkle_Root in the database.
5. WHEN the Merkle_Root and `batch_id` are stored, THE Merkle_Engine SHALL invoke the MerkleAnchor contract on Starknet to anchor the Merkle_Root via the Paymaster.

---

### Requirement 13: Starknet MerkleAnchor Contract

**User Story:** As a system operator, I want Merkle roots anchored in a Cairo 1 smart contract on Starknet, so that anyone can verify the integrity of a batch of transactions on-chain.

#### Acceptance Criteria

1. THE MerkleAnchor contract SHALL expose a `commit_root(batch_id: u64, root: felt252)` function that stores the Merkle_Root for the given `batch_id`.
2. THE MerkleAnchor contract SHALL expose a `get_root(batch_id: u64) -> felt252` function that returns the stored Merkle_Root for the given `batch_id`.
3. THE MerkleAnchor contract SHALL maintain a `latest_batch_id` storage variable that is updated to the most recently committed `batch_id` on each `commit_root` call.
4. IF `commit_root` is called with a `batch_id` that already has a stored root, THEN THE MerkleAnchor contract SHALL reject the call and preserve the existing root.
5. THE MerkleAnchor contract SHALL use a `LegacyMap<u64, felt252>` for the `roots` storage variable.

---

### Requirement 14: Paymaster Integration

**User Story:** As a user, I want Starknet transactions to be gasless from my perspective, so that I do not need to hold STRK or ETH to use GlobePay.

#### Acceptance Criteria

1. WHEN the Merkle_Engine submits a `commit_root` transaction to Starknet, THE API SHALL route the transaction through a Paymaster so that gas fees are not charged to the user.
2. THE Paymaster integration SHALL support mock mode for development and testing environments where no real gas is consumed.
3. WHERE a production Paymaster (e.g., Starkzap or Argent) is configured, THE API SHALL use the configured Paymaster endpoint to sponsor the Starknet transaction.

---

### Requirement 15: Merkle Proof Generation

**User Story:** As a user or auditor, I want to retrieve a Merkle inclusion proof for a specific transaction, so that I can independently verify the transaction was included in an anchored batch.

#### Acceptance Criteria

1. WHEN the Proof_Generator receives a request with a `tx_id`, THE Proof_Generator SHALL return the Merkle inclusion proof (sibling hashes from leaf to root), the `batch_id`, and the Merkle_Root for that transaction.
2. IF the `tx_id` has not yet been assigned to a Batch, THEN THE Proof_Generator SHALL return a response indicating the transaction is not yet anchored.
3. THE Proof_Generator SHALL return proof data in a format that allows independent verification against the on-chain Merkle_Root stored in the MerkleAnchor contract.

---

### Requirement 16: QR Code Payment Initiation

**User Story:** As a Sender, I want to scan a QR code to pre-fill payment details, so that I can initiate payments quickly without manually entering receiver information.

#### Acceptance Criteria

1. WHEN a Sender scans a QR code in the Mobile_App, THE Mobile_App SHALL parse the QR code data and pre-fill the `receiver_id` and optionally the `amount` on the payment screen.
2. THE Mobile_App SHALL support mock QR code data for development and testing environments.
3. IF the QR code data is malformed or missing required fields, THEN THE Mobile_App SHALL display an error message and SHALL NOT pre-fill any payment fields.

---

### Requirement 17: Transaction Status Display

**User Story:** As a Sender, I want to see the outcome of my payment after submission, so that I know whether my transaction succeeded or is pending.

#### Acceptance Criteria

1. WHEN the API returns a successful response to a `POST /send` request, THE Mobile_App SHALL display a transaction success screen showing the `tx_id`, amount, and Receiver.
2. WHEN the API returns an error response to a `POST /send` request, THE Mobile_App SHALL display a descriptive error message corresponding to the error type (signature failure, nonce mismatch, risk hold, or insufficient balance).
3. THE Mobile_App SHALL display the transaction status as "pending" until the Ledger_Transaction status transitions to "committed".

---

### Requirement 18: Multi-Device Nonce Isolation

**User Story:** As a user with multiple devices, I want each device to maintain its own independent nonce, so that transactions from different devices do not conflict.

#### Acceptance Criteria

1. THE API SHALL maintain a separate Nonce sequence for each unique `device_id` registered to a user.
2. WHEN the API validates a Nonce for a `POST /send` request, THE API SHALL compare the submitted Nonce against the expected next Nonce for the specific `device_id` in the request, not a global per-user Nonce.
3. THE API SHALL maintain a separate on-chain Nonce (used in TX_Commitment for Starknet replay protection) that is independent from the device-level Nonce used for API replay protection.
