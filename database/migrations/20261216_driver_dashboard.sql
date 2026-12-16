-- Driver availability, ride assignment and simple trip progress tracking.
-- Safe to run on an existing database.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS driver_online BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS assigned_driver_id INTEGER REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS driver_status VARCHAR(20) NOT NULL DEFAULT 'unassigned';

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS driver_completed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookings_driver_status_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_driver_status_check
      CHECK (driver_status IN ('unassigned', 'offered', 'accepted', 'rejected', 'started', 'completed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS bookings_assigned_driver_status_idx
  ON public.bookings (assigned_driver_id, driver_status);

CREATE INDEX IF NOT EXISTS bookings_driver_completed_at_idx
  ON public.bookings (assigned_driver_id, driver_completed_at)
  WHERE driver_status = 'completed';
