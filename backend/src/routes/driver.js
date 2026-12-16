import express from "express";
import pool from "../db.js";
import { authenticate, authorizeDriver } from "../middleware/auth.js";
import { encryptDriverDocument } from "../services/driverDocumentsService.js";
import { renderNoticeEmail, renderNoticeText, sendEmailSafely } from "../services/emailService.js";
import { hashPickupOtp } from "../services/pickupOtpService.js";
import { timingSafeEqual } from "node:crypto";

const router = express.Router();
const driverAccess = [authenticate, authorizeDriver];
const allowedDocumentTypes = new Set(["licence", "aadhaar", "car_photo", "rc"]);
const documentUpload = express.raw({
  type: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  limit: "5mb",
});

router.get("/dashboard", ...driverAccess, async (req, res) => {
  try {
    const [driverResult, ridesResult, earningsResult, pendingResult] = await Promise.all([
      pool.query(`
        SELECT u.driver_online, fv.model AS driver_vehicle_model,
          fv.registration AS driver_vehicle_registration, fv.category AS driver_vehicle_category
        FROM public.users u
        LEFT JOIN public.fleet_vehicles fv ON fv.assigned_driver_id = u.id AND fv.is_active = TRUE
        WHERE u.id = $1 AND u.role = 'driver'
      `, [req.user.id]),
      pool.query(`
        SELECT b.id, b.booking_reference, b.from_location, b.to_location, b.travel_date, b.travel_time,
          b.vehicle_type, b.distance_km, b.fare_distance_km, b.total_fare, b.status, b.driver_status,
          b.driver_cancel_request_status, b.driver_cancel_request_reason,
          u.name AS customer_name,
          CASE WHEN b.driver_status <> 'completed'
            AND b.travel_date + COALESCE(b.travel_time, TIME '00:00') <=
              (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata') + INTERVAL '2 hours'
            THEN u.mobile ELSE NULL END AS customer_mobile
        FROM public.bookings b
        LEFT JOIN public.users u ON b.user_id = u.id
        WHERE b.assigned_driver_id = $1
          AND b.driver_status IN ('offered', 'accepted', 'arrived', 'started', 'dropoff_arrived', 'customer_not_found')
          AND b.travel_date BETWEEN (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
            AND (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date + 1
      ORDER BY CASE b.driver_status WHEN 'started' THEN 0 WHEN 'dropoff_arrived' THEN 1 WHEN 'arrived' THEN 2 WHEN 'accepted' THEN 3 ELSE 4 END,
          b.travel_date ASC, b.travel_time ASC
      `, [req.user.id]),
      pool.query(`
        SELECT
          COALESCE(SUM(total_fare) FILTER (WHERE (driver_completed_at AT TIME ZONE 'Asia/Kolkata')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date), 0)::numeric AS today_earnings,
          COUNT(*) FILTER (WHERE (driver_completed_at AT TIME ZONE 'Asia/Kolkata')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)::int AS today_trips,
          COALESCE(SUM(total_fare) FILTER (WHERE driver_completed_at AT TIME ZONE 'Asia/Kolkata' >= date_trunc('week', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')), 0)::numeric AS week_earnings,
          COALESCE(SUM(total_fare) FILTER (WHERE driver_completed_at AT TIME ZONE 'Asia/Kolkata' >= date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')), 0)::numeric AS month_earnings
        FROM public.bookings
        WHERE assigned_driver_id = $1
          AND driver_status = 'completed'
          AND driver_completed_at IS NOT NULL
      `, [req.user.id]),
      pool.query(`
        SELECT COALESCE(SUM(total_fare), 0)::numeric AS amount
        FROM public.bookings
        WHERE assigned_driver_id = $1 AND driver_status = 'completed'
          AND driver_payout_status = 'pending'
      `, [req.user.id]),
    ]);
    if (!driverResult.rows.length) return res.status(403).json({ message: "Driver account not found." });
    return res.json({
      online: Boolean(driverResult.rows[0].driver_online),
      vehicle: {
        model: driverResult.rows[0].driver_vehicle_model,
        registration: driverResult.rows[0].driver_vehicle_registration,
        category: driverResult.rows[0].driver_vehicle_category,
      },
      rides: ridesResult.rows,
      today: {
        earnings: Number(earningsResult.rows[0]?.today_earnings || 0),
        trips: Number(earningsResult.rows[0]?.today_trips || 0),
        rating: null,
      },
      weekEarnings: Number(earningsResult.rows[0]?.week_earnings || 0),
      monthEarnings: Number(earningsResult.rows[0]?.month_earnings || 0),
      pendingPayment: Number(pendingResult.rows[0]?.amount || 0),
    });
  } catch (error) {
    console.error("DRIVER DASHBOARD ERROR:", error.message);
    return res.status(500).json({ message: "Unable to load the driver dashboard." });
  }
});

router.get("/history", ...driverAccess, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT b.id, b.booking_reference, b.from_location, b.to_location,
        b.travel_date, b.travel_time, b.vehicle_type, b.distance_km,
        b.total_fare, b.status, b.driver_status, b.driver_cancel_request_status,
        b.driver_cancel_request_reason, b.driver_payout_status,
        b.driver_payment_method, b.driver_customer_rating,
        b.created_at, b.driver_completed_at,
        pv.refund_status, pv.refund_amount
      FROM public.bookings b
      LEFT JOIN LATERAL (
        SELECT refund_status, refund_amount
        FROM public.payment_verifications
        WHERE booking_id = b.id
        ORDER BY created_at DESC LIMIT 1
      ) pv ON TRUE
      WHERE b.assigned_driver_id = $1
      ORDER BY b.travel_date DESC NULLS LAST, b.travel_time DESC NULLS LAST, b.created_at DESC
    `, [req.user.id]);
    return res.json(result.rows);
  } catch (error) {
    console.error("DRIVER BOOKING HISTORY ERROR:", error.message);
    return res.status(500).json({ message: "Unable to load your booking history." });
  }
});

router.patch("/availability", ...driverAccess, async (req, res) => {
  if (typeof req.body?.online !== "boolean") return res.status(400).json({ message: "Choose online or offline." });
  try {
    await pool.query("UPDATE public.users SET driver_online = $1 WHERE id = $2 AND role = 'driver'", [req.body.online, req.user.id]);
    return res.json({ success: true, online: req.body.online });
  } catch (error) {
    console.error("DRIVER AVAILABILITY ERROR:", error.message);
    return res.status(500).json({ message: "Unable to update availability." });
  }
});

router.patch("/bookings/:id/decision", ...driverAccess, async (req, res) => {
  const decision = String(req.body?.decision || "").toLowerCase();
  if (!["accepted", "rejected"].includes(decision)) return res.status(400).json({ message: "Choose accept or reject." });
  try {
    const result = await pool.query(`
      UPDATE public.bookings
      SET driver_status = $1
      WHERE id = $2 AND assigned_driver_id = $3 AND driver_status = 'offered'
      RETURNING id, booking_reference, driver_status
    `, [decision, req.params.id, req.user.id]);
    if (!result.rows.length) return res.status(409).json({ message: "This ride request is no longer available." });
    return res.json({ success: true, booking: result.rows[0] });
  } catch (error) {
    console.error("DRIVER RIDE DECISION ERROR:", error.message);
    return res.status(500).json({ message: "Unable to update this ride request." });
  }
});

router.post("/bookings/:id/pickup-otp/verify", ...driverAccess, async (req, res) => {
  const code = String(req.body?.otp || "").trim();
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ message: "Enter the customer’s 6-digit pickup OTP." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(`
      SELECT pickup_otp_hash, pickup_otp_attempts
      FROM public.bookings
      WHERE id = $1 AND assigned_driver_id = $2
        AND driver_status = 'arrived' AND status = 'confirmed'
      FOR UPDATE
    `, [req.params.id, req.user.id]);
    const booking = result.rows[0];
    if (!booking) {
      await client.query("ROLLBACK");
      return res.status(409).json({ message: "Pickup verification is only available after you mark that you have reached the pickup point." });
    }
    if (!booking.pickup_otp_hash) {
      await client.query("ROLLBACK");
      return res.status(409).json({ message: "Pickup OTP is not available. Ask GoTrip Support to resend the booking confirmation." });
    }
    if (Number(booking.pickup_otp_attempts || 0) >= 5) {
      await client.query("ROLLBACK");
      return res.status(429).json({ message: "Too many incorrect attempts. Contact GoTrip Support to verify this pickup." });
    }
    const suppliedHash = Buffer.from(hashPickupOtp(code), "hex");
    const storedHash = Buffer.from(booking.pickup_otp_hash, "hex");
    if (suppliedHash.length !== storedHash.length || !timingSafeEqual(suppliedHash, storedHash)) {
      await client.query("UPDATE public.bookings SET pickup_otp_attempts = pickup_otp_attempts + 1 WHERE id = $1", [req.params.id]);
      await client.query("COMMIT");
      return res.status(400).json({ message: "That pickup OTP is incorrect. Please check with the customer and try again." });
    }
    const updated = await client.query(`
      UPDATE public.bookings
      SET driver_status = 'started', pickup_otp_verified_at = CURRENT_TIMESTAMP
      WHERE id = $1 AND assigned_driver_id = $2 AND driver_status = 'arrived'
      RETURNING id, booking_reference, driver_status
    `, [req.params.id, req.user.id]);
    await client.query("COMMIT");
    return res.json({ success: true, booking: updated.rows[0], message: "Pickup OTP verified. The trip has started." });
  } catch (error) {
    if (client) { try { await client.query("ROLLBACK"); } catch {} }
    console.error("DRIVER PICKUP OTP VERIFICATION ERROR:", error.message);
    if (error.code === "42703") return res.status(503).json({ message: "Pickup verification is not set up yet. Apply the driver trip verification migration." });
    return res.status(500).json({ message: "Unable to verify the pickup OTP." });
  } finally {
    client?.release();
  }
});

router.patch("/bookings/:id/status", ...driverAccess, async (req, res) => {
  const nextStatus = String(req.body?.status || "").toLowerCase();
  if (!["arrived", "dropoff_arrived", "completed", "customer_not_found"].includes(nextStatus)) {
    return res.status(400).json({ message: "Choose a valid trip update." });
  }
  const allowedFrom = {
    arrived: "accepted",
    dropoff_arrived: "started",
    completed: "dropoff_arrived",
    customer_not_found: "arrived",
  };
  const paymentMethod = String(req.body?.paymentMethod || "").toLowerCase();
  const customerRating = Number(req.body?.customerRating);
  if (nextStatus === "completed" && !["cash", "upi"].includes(paymentMethod)) {
    return res.status(400).json({ message: "Choose whether the fare was collected by cash or UPI." });
  }
  if (nextStatus === "completed" && (!Number.isInteger(customerRating) || customerRating < 1 || customerRating > 5)) {
    return res.status(400).json({ message: "Rate the customer from 1 to 5 stars before completing the trip." });
  }
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(`
      UPDATE public.bookings
      SET driver_status = $1::varchar,
          status = CASE WHEN $1::varchar = 'completed'::varchar THEN 'completed'::varchar ELSE status END,
          driver_completed_at = CASE WHEN $1::varchar = 'completed'::varchar THEN CURRENT_TIMESTAMP ELSE driver_completed_at END,
          driver_payout_status = CASE WHEN $1::varchar = 'completed'::varchar THEN 'pending'::varchar ELSE driver_payout_status END,
          driver_payment_method = CASE WHEN $1::varchar = 'completed'::varchar THEN $5::varchar ELSE driver_payment_method END,
          driver_customer_rating = CASE WHEN $1::varchar = 'completed'::varchar THEN $6::smallint ELSE driver_customer_rating END
      WHERE id = $2 AND assigned_driver_id = $4
        AND driver_status = $3::varchar AND status = 'confirmed'::varchar
      RETURNING id, booking_reference, total_fare, driver_status
    `, [nextStatus, req.params.id, allowedFrom[nextStatus], req.user.id, paymentMethod || null, Number.isInteger(customerRating) ? customerRating : null]);
    if (!result.rows.length) {
      await client.query("ROLLBACK");
      return res.status(409).json({ message: "That trip update is not available in the current trip stage." });
    }

    if (nextStatus === "customer_not_found") {
      const booking = result.rows[0];
      const ticket = await client.query(`
        INSERT INTO public.support_tickets (user_id, booking_reference, subject, message, status)
        VALUES ($1, $2, 'Driver report: customer not found', $3, 'open')
        RETURNING id
      `, [req.user.id, booking.booking_reference, `Driver reported that the customer could not be found at pickup for booking ${booking.booking_reference}. Please contact the driver and customer.`]);
      const rows = [
        { label: "Ticket reference", value: `TK-${ticket.rows[0].id}` },
        { label: "Booking ID", value: booking.booking_reference },
        { label: "Driver", value: req.user.email || `Driver ${req.user.id}` },
      ];
      if (process.env.SUPPORT_EMAIL?.trim()) {
        void sendEmailSafely({
          to: process.env.SUPPORT_EMAIL.trim(),
          subject: `Action required: Customer not found · ${booking.booking_reference}`,
          text: renderNoticeText({ intro: "A driver reported that the customer was not at the pickup location. Please contact both parties.", rows }),
          html: renderNoticeEmail({ label: "Driver support request", title: "Customer not found at pickup", intro: "A driver needs support with this pickup. Please contact both parties.", rows }),
        }, "Driver customer-not-found alert");
      }
    }
    await client.query("COMMIT");
    return res.json({ success: true, booking: result.rows[0], fare: nextStatus === "completed" ? Number(result.rows[0].total_fare || 0) : undefined });
  } catch (error) {
    if (client) { try { await client.query("ROLLBACK"); } catch {} }
    console.error("DRIVER TRIP STATUS ERROR:", {
      code: error.code, message: error.message, constraint: error.constraint,
      detail: error.detail, table: error.table, column: error.column,
    });
    if (error.code === "23514") return res.status(409).json({ message: "The database still has an older trip-status rule. Apply 20261216_driver_trip_verification.sql, then retry." });
    if (error.code === "42703") return res.status(503).json({ message: "The driver trip verification migration is missing. Apply 20261216_driver_trip_verification.sql, then retry." });
    return res.status(500).json({ message: "Unable to update this trip." });
  } finally {
    client?.release();
  }
});

router.post("/bookings/:id/stop-request", ...driverAccess, async (req, res) => {
  const checkpoint = String(req.body?.checkpoint || "").toLowerCase();
  const reason = String(req.body?.reason || "").trim();
  const allowed = { pickup: "arrived", dropoff: "started" };
  if (!allowed[checkpoint]) return res.status(400).json({ message: "Choose pickup or drop-off." });
  if (reason.length < 5 || reason.length > 500) return res.status(400).json({ message: "Please enter a reason of 5 to 500 characters." });
  try {
    const bookingResult = await pool.query(`
      SELECT booking_reference FROM public.bookings
      WHERE id = $1 AND assigned_driver_id = $2 AND driver_status = $3
        AND status = 'confirmed'
    `, [req.params.id, req.user.id, allowed[checkpoint]]);
    if (!bookingResult.rows.length) return res.status(409).json({ message: "This stop report is not available at the current trip stage." });
    const bookingReference = bookingResult.rows[0].booking_reference;
    const ticket = await pool.query(`
      INSERT INTO public.support_tickets (user_id, booking_reference, subject, message, status)
      VALUES ($1, $2, $3, $4, 'open') RETURNING id
    `, [req.user.id, bookingReference, `Customer requested a stop · ${checkpoint}`, `Driver reports that the customer requested a stop at the ${checkpoint}. Reason: ${reason}`]);
    const rows = [
      { label: "Ticket reference", value: `TK-${ticket.rows[0].id}` },
      { label: "Booking ID", value: bookingReference },
      { label: "Checkpoint", value: checkpoint === "pickup" ? "Pickup" : "Drop-off" },
      { label: "Driver reason", value: reason },
    ];
    if (process.env.SUPPORT_EMAIL?.trim()) {
      void sendEmailSafely({
        to: process.env.SUPPORT_EMAIL.trim(),
        subject: `Customer requested a stop · ${bookingReference}`,
        text: renderNoticeText({ intro: "A driver reported a customer-requested stop. Please review and follow up.", rows }),
        html: renderNoticeEmail({ label: "Driver support request", title: "Customer requested a stop", intro: "A driver reported a customer-requested stop. Please review and follow up.", rows }),
      }, "Driver stop request alert");
    }
    return res.status(201).json({ success: true, message: "Stop request sent to GoTrip Support. Please wait for guidance before continuing." });
  } catch (error) {
    console.error("DRIVER STOP REQUEST ERROR:", error.message);
    return res.status(500).json({ message: "Unable to send the stop request. Please contact GoTrip Support." });
  }
});

router.post("/bookings/:id/cancellation-request", ...driverAccess, async (req, res) => {
  const reason = String(req.body?.reason || "").trim();
  if (reason.length < 5 || reason.length > 500) return res.status(400).json({ message: "Enter a reason between 5 and 500 characters." });
  try {
    const result = await pool.query(`
      UPDATE public.bookings
      SET driver_cancel_request_status = 'pending',
          driver_cancel_request_reason = $1,
          driver_cancel_requested_at = CURRENT_TIMESTAMP
      WHERE id = $2 AND assigned_driver_id = $3
        AND driver_status IN ('accepted', 'arrived')
        AND driver_cancel_request_status <> 'pending'
      RETURNING booking_reference
    `, [reason, req.params.id, req.user.id]);
    if (!result.rows.length) return res.status(409).json({ message: "A cancellation request is unavailable for this trip stage." });
    const bookingReference = result.rows[0].booking_reference;
    await pool.query(`
      INSERT INTO public.support_tickets (user_id, booking_reference, subject, message, status)
      VALUES ($1, $2, 'Driver cancellation approval required', $3, 'open')
    `, [req.user.id, bookingReference, `Driver cancellation request: ${reason}`]);
    return res.json({ success: true, message: "Your reason has been sent to GoTrip Support. The booking remains active until an admin approves the request." });
  } catch (error) {
    console.error("DRIVER CANCELLATION REQUEST ERROR:", error.message);
    return res.status(500).json({ message: "Unable to send the cancellation request." });
  }
});

router.get("/documents", ...driverAccess, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT document_type, file_name, file_size, review_status, uploaded_at
      FROM public.driver_documents WHERE driver_id = $1 ORDER BY document_type
    `, [req.user.id]);
    return res.json(result.rows);
  } catch (error) {
    console.error("DRIVER DOCUMENT LIST ERROR:", error.message);
    return res.status(500).json({ message: "Unable to load your documents." });
  }
});

router.put("/documents/:type", ...driverAccess, documentUpload, async (req, res) => {
  const documentType = String(req.params.type || "").toLowerCase();
  const mimeType = String(req.headers["content-type"] || "").toLowerCase();
  if (!allowedDocumentTypes.has(documentType)) return res.status(400).json({ message: "Choose Licence, Aadhaar, Car photo, or RC." });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ message: "Choose a file to upload." });
  if (!new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]).has(mimeType)) {
    return res.status(415).json({ message: "Upload a JPG, PNG, WebP, or PDF file." });
  }
  try {
    const { encryptedContent, encryptionIv, encryptionTag } = encryptDriverDocument(req.body);
    const suppliedName = decodeURIComponent(String(req.headers["x-file-name"] || "document")).replace(/[\\/:\0-\x1f]/g, "_").slice(0, 180);
    const result = await pool.query(`
      INSERT INTO public.driver_documents
        (driver_id, document_type, file_name, mime_type, file_size, encrypted_content, encryption_iv, encryption_tag, review_status, uploaded_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', CURRENT_TIMESTAMP)
      ON CONFLICT (driver_id, document_type) DO UPDATE SET
        file_name = EXCLUDED.file_name, mime_type = EXCLUDED.mime_type,
        file_size = EXCLUDED.file_size, encrypted_content = EXCLUDED.encrypted_content,
        encryption_iv = EXCLUDED.encryption_iv, encryption_tag = EXCLUDED.encryption_tag,
        review_status = 'pending', uploaded_at = CURRENT_TIMESTAMP
      RETURNING document_type, file_name, file_size, review_status, uploaded_at
    `, [req.user.id, documentType, suppliedName, mimeType, req.body.length, encryptedContent, encryptionIv, encryptionTag]);
    return res.status(200).json({ success: true, document: result.rows[0] });
  } catch (error) {
    console.error("DRIVER DOCUMENT UPLOAD ERROR:", error.message);
    return res.status(error.statusCode || 500).json({ message: error.statusCode ? error.message : "Unable to upload this document." });
  }
});

export default router;
