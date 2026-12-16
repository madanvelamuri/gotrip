-- Store the refund transfer's own UTR/reference (separate from the customer's payment UTR).
-- Safe to run on an existing database.
ALTER TABLE payment_verifications
  ADD COLUMN IF NOT EXISTS refund_reference VARCHAR(100);
