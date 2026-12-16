-- Store trip direction and billed distance separately; remove the Sedan tier.
-- Safe to run on an existing database.

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS trip_direction VARCHAR(20) NOT NULL DEFAULT 'one_way';

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS fare_distance_km NUMERIC(10,2);

UPDATE bookings
SET fare_distance_km = distance_km
WHERE fare_distance_km IS NULL;

ALTER TABLE bookings
  ALTER COLUMN fare_distance_km SET NOT NULL;

DELETE FROM pricing
WHERE LOWER(vehicle_type) = 'sedan';
