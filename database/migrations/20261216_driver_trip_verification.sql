-- Secure pickup OTP, drop-off checkpoint and driver-reported payment/rating.
-- Safe to run on an existing public.bookings table.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS pickup_otp_hash TEXT,
  ADD COLUMN IF NOT EXISTS pickup_otp_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pickup_otp_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pickup_otp_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS driver_payment_method VARCHAR(10),
  ADD COLUMN IF NOT EXISTS driver_customer_rating SMALLINT;

DO $$
DECLARE old_constraint RECORD;
BEGIN
  FOR old_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%driver_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.bookings DROP CONSTRAINT %I', old_constraint.conname);
  END LOOP;
END $$;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_driver_status_check
  CHECK (driver_status IN (
    'unassigned', 'offered', 'accepted', 'rejected', 'arrived',
    'started', 'dropoff_arrived', 'completed', 'customer_not_found', 'cancelled'
  ));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookings_driver_payment_method_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_driver_payment_method_check
      CHECK (driver_payment_method IS NULL OR driver_payment_method IN ('cash', 'upi'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookings_driver_customer_rating_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_driver_customer_rating_check
      CHECK (driver_customer_rating IS NULL OR driver_customer_rating BETWEEN 1 AND 5);
  END IF;
END $$;
