-- Store the customer's booking reference with a support ticket.
-- Safe to run on an existing database.
ALTER TABLE support_tickets
  ADD COLUMN IF NOT EXISTS booking_reference VARCHAR(50);
