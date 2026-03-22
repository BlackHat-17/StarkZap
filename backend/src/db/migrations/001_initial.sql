-- GlobePay initial schema migration

CREATE TABLE users (
  user_id UUID PRIMARY KEY,
  phone TEXT UNIQUE,
  pan TEXT
);

CREATE TABLE devices (
  device_id TEXT PRIMARY KEY,
  user_id UUID,
  public_key TEXT,
  nonce BIGINT DEFAULT 0,
  chain_nonce BIGINT DEFAULT 0
);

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

CREATE UNIQUE INDEX one_debit_per_tx ON ledger_entries(tx_id) WHERE type='debit';
CREATE UNIQUE INDEX one_credit_per_tx ON ledger_entries(tx_id) WHERE type='credit';

CREATE TABLE merkle_batches (
  batch_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  merkle_root TEXT,
  tx_count INT,
  anchored_at TIMESTAMP
);
