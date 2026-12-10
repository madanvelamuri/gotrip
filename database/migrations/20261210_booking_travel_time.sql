-- Keep pickup time separately from the trip date (India local time).
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS travel_time TIME;
