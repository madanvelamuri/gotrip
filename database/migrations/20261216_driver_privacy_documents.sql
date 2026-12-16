-- Driver customer-privacy window, support-reviewed cancellations and private documents.
-- Safe to run after 20261216_driver_dashboard.sql.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS driver_cancel_request_status VARCHAR(20) NOT NULL DEFAULT 'none';
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS driver_cancel_request_reason TEXT;
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS driver_cancel_requested_at TIMESTAMPTZ;
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS driver_payout_status VARCHAR(20) NOT NULL DEFAULT 'pending';

CREATE TABLE IF NOT EXISTS public.fleet_vehicles (
  id BIGSERIAL PRIMARY KEY,
  model VARCHAR(100) NOT NULL,
  registration VARCHAR(30) NOT NULL UNIQUE,
  category VARCHAR(40) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_driver_id INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS fleet_vehicles_one_active_per_driver_idx
  ON public.fleet_vehicles (assigned_driver_id)
  WHERE assigned_driver_id IS NOT NULL AND is_active = TRUE;

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_driver_status_check;
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_driver_status_check
  CHECK (driver_status IN (
    'unassigned', 'offered', 'accepted', 'rejected', 'arrived',
    'started', 'completed', 'customer_not_found', 'cancelled'
  ));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookings_driver_cancel_request_status_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_driver_cancel_request_status_check
      CHECK (driver_cancel_request_status IN ('none', 'pending', 'approved', 'rejected'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookings_driver_payout_status_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_driver_payout_status_check
      CHECK (driver_payout_status IN ('pending', 'paid'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.driver_documents (
  id BIGSERIAL PRIMARY KEY,
  driver_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  document_type VARCHAR(20) NOT NULL CHECK (document_type IN ('licence', 'aadhaar', 'car_photo', 'rc')),
  file_name VARCHAR(180) NOT NULL,
  mime_type VARCHAR(80) NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size > 0 AND file_size <= 5242880),
  encrypted_content BYTEA NOT NULL,
  encryption_iv BYTEA NOT NULL,
  encryption_tag BYTEA NOT NULL,
  review_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'approved', 'rejected')),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (driver_id, document_type)
);

CREATE INDEX IF NOT EXISTS driver_documents_driver_idx
  ON public.driver_documents (driver_id, document_type);
