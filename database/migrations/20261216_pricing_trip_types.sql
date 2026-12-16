-- Keep existing vehicle categories and support separate trip types.
-- Safe to run on an existing database.

ALTER TABLE pricing
  ADD COLUMN IF NOT EXISTS trip_type VARCHAR(20) NOT NULL DEFAULT 'outstation';

ALTER TABLE pricing
  DROP CONSTRAINT IF EXISTS pricing_vehicle_type_key;

CREATE UNIQUE INDEX IF NOT EXISTS pricing_vehicle_trip_type_unique_idx
  ON pricing (vehicle_type, trip_type);

