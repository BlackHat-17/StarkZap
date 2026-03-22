-- Fix merkle_batches.batch_id to auto-generate via sequence
ALTER TABLE merkle_batches
  ALTER COLUMN batch_id ADD GENERATED ALWAYS AS IDENTITY;
