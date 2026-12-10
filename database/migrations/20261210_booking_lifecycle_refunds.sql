-- Track automatic GoTrip cancellations and the manual UPI refund follow-up.
-- Safe to run on an existing database.

ALTER TABLE payment_verifications
  ADD COLUMN IF NOT EXISTS refund_status VARCHAR(20) NOT NULL DEFAULT 'not_required';

ALTER TABLE payment_verifications
  ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(12, 2);

ALTER TABLE payment_verifications
  ADD COLUMN IF NOT EXISTS refund_requested_at TIMESTAMPTZ;

ALTER TABLE payment_verifications
  ADD COLUMN IF NOT EXISTS refund_processed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'payment_verifications_refund_status_check'
      AND conrelid = 'payment_verifications'::regclass
  ) THEN
    ALTER TABLE payment_verifications
      ADD CONSTRAINT payment_verifications_refund_status_check
      CHECK (refund_status IN ('not_required', 'pending', 'processed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS payment_verifications_refund_status_idx
  ON payment_verifications (refund_status)
  WHERE refund_status = 'pending';
