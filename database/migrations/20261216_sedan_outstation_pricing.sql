-- Keep existing pricing rows while adding Sedan at ₹14/km for one-way outstation trips.
-- Safe to run on an existing database.

ALTER TABLE pricing
  ADD COLUMN IF NOT EXISTS trip_type VARCHAR(20) NOT NULL DEFAULT 'outstation';

ALTER TABLE pricing
  DROP CONSTRAINT IF EXISTS pricing_vehicle_type_key;

CREATE UNIQUE INDEX IF NOT EXISTS pricing_vehicle_trip_type_unique_idx
  ON pricing (vehicle_type, trip_type);

UPDATE pricing
SET rate_per_km = 14,
    active = TRUE
WHERE LOWER(vehicle_type) = 'sedan'
  AND LOWER(trip_type) = 'outstation';

INSERT INTO pricing (vehicle_type, rate_per_km, trip_type, active)
SELECT 'Sedan', 14, 'outstation', TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM pricing
  WHERE LOWER(vehicle_type) = 'sedan'
    AND LOWER(trip_type) = 'outstation'
);
