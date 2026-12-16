
import express from "express";
import pool from "../db.js";
import {
  authenticate,
  authorizeAdmin,
} from "../middleware/auth.js";
import { getAppUrl, renderNoticeEmail, renderNoticeText, sendEmailSafely } from "../services/emailService.js";
import { processExpiredBookings } from "../services/bookingLifecycleService.js";
import { decryptDriverDocument } from "../services/driverDocumentsService.js";
import { createPickupOtp } from "../services/pickupOtpService.js";

const router = express.Router();

// ========================================
// ADMIN AUTHENTICATION
// ========================================

const adminAccess = [authenticate, authorizeAdmin];

function shortPlaceName(value) {
  const parts = String(value || "").split(",").map((part) => part.trim()).filter(Boolean);
  const place = parts.find((part) => !/\b(road|rd|street|st|cross|clinic|hospital|apartment|near|opposite|opp)\b/i.test(part)) || parts[0] || "Location";
  return place.replace(/\b(urban|mandal|district|city|corporation)\b/gi, "").replace(/\s+/g, " ").trim() || "Location";
}

function formatRefundDate(value) {
  const date = value ? new Date(value) : new Date();
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(date);
}

function omitPickupOtpSecrets(booking) {
  const { pickup_otp_hash, pickup_otp_attempts, ...safeBooking } = booking;
  return safeBooking;
}

async function notifyBookingCustomer(booking, { subject, title, intro, statusLabel, statusValue, pickupOtp }) {
  try {
    const result = await pool.query("SELECT email, name FROM users WHERE id = $1", [booking.user_id]);
    const customer = result.rows[0];
    if (!customer?.email) return;
    const rows = [
      { label: "Booking reference", value: booking.booking_reference },
      ...(statusLabel ? [{ label: statusLabel, value: statusValue }] : []),
      { label: "Route", value: `${booking.from_location} → ${booking.to_location}` },
      { label: "Pickup", value: booking.travel_date ? `${booking.travel_date}${booking.travel_time ? ` · ${String(booking.travel_time).slice(0, 5)}` : ""} (India time)` : "To be confirmed" },
      ...(pickupOtp ? [{ label: "Pickup verification OTP", value: pickupOtp }] : []),
    ];
    const greeting = `Hi ${customer.name || "traveller"}, ${intro}${pickupOtp ? " Your pickup OTP is included below. Share it with your driver only when you are together at the pickup location." : ""}`;
    const actions = statusValue === "cancelled"
      ? [{ label: "Rebook Now", url: getAppUrl("dashboard") }]
      : statusValue === "completed"
        ? [
            { label: "Rate Your Trip", url: getAppUrl("dashboard?feedback=1") },
            { label: "Book Again", url: getAppUrl("dashboard") },
          ]
        : [];
    const text = renderNoticeText({ intro: greeting, rows, actions });
    await sendEmailSafely({
      to: customer.email,
      subject,
      text,
      html: renderNoticeEmail({ label: "Booking update", title, intro: greeting, rows, actions }),
    }, "Booking status email");
  } catch (error) {
    console.error("Booking status email lookup failed:", error.message);
  }
}

async function notifyTicketCustomer(ticket, { subject, title, intro, includeResolution = false }) {
  try {
    let email = ticket.message?.match(/(?:^|\n)Email:\s*([^\s\r\n]+)/i)?.[1]?.trim();
    if (ticket.user_id) {
      const result = await pool.query("SELECT email, name FROM users WHERE id = $1", [ticket.user_id]);
      email = result.rows[0]?.email || email;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    const rows = [
      { label: "Ticket reference", value: `TK-${ticket.id}` },
      { label: "Booking ID", value: ticket.booking_reference || "Not provided" },
      { label: "Topic", value: ticket.subject },
      { label: "Your message", value: ticket.message || "Not provided" },
      { label: "Status", value: ticket.status.replaceAll("_", " ") },
      ...(includeResolution && ticket.resolution ? [{ label: "Team response", value: ticket.resolution }] : []),
    ];
    const text = renderNoticeText({ intro, rows });
    await sendEmailSafely({
      to: email,
      subject,
      text,
      html: renderNoticeEmail({ label: "GoTrip support", title, intro, rows }),
    }, "Support ticket update");
  } catch (error) {
    console.error("Support ticket email lookup failed:", error.message);
  }
}

// ========================================
// GET ALL BOOKINGS
// GET /api/admin/bookings
// ========================================

router.get("/drivers", ...adminAccess, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT u.id, u.name, u.email, u.mobile, u.driver_online,
        fv.model AS driver_vehicle_model, fv.registration AS driver_vehicle_registration, fv.category AS driver_vehicle_category
      FROM public.users u
      LEFT JOIN public.fleet_vehicles fv ON fv.assigned_driver_id = u.id AND fv.is_active = TRUE
      WHERE u.role = 'driver'
      ORDER BY u.name ASC
    `);
    return res.json(result.rows);
  } catch (error) {
    console.error("ADMIN DRIVER LIST ERROR:", error.message);
    return res.status(500).json({ message: "Unable to load drivers." });
  }
});

router.get("/fleet-vehicles", ...adminAccess, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT fv.id, fv.model, fv.registration, fv.category, fv.is_active, fv.assigned_driver_id,
        u.name AS driver_name
      FROM public.fleet_vehicles fv
      LEFT JOIN public.users u ON u.id = fv.assigned_driver_id
      ORDER BY fv.is_active DESC, fv.model ASC
    `);
    return res.json(result.rows);
  } catch (error) {
    console.error("ADMIN FLEET LIST ERROR:", error.message);
    return res.status(500).json({ message: "Unable to load GoTrip fleet vehicles." });
  }
});

router.post("/fleet-vehicles", ...adminAccess, async (req, res) => {
  const model = String(req.body?.model || "").trim();
  const registration = String(req.body?.registration || "").trim().toUpperCase();
  const category = String(req.body?.category || "").trim();
  if (!model || !registration || !category || model.length > 100 || registration.length > 30 || category.length > 40) {
    return res.status(400).json({ message: "Enter a vehicle model, registration number, and category." });
  }
  try {
    const result = await pool.query(`
      INSERT INTO public.fleet_vehicles (model, registration, category)
      VALUES ($1, $2, $3)
      RETURNING id, model, registration, category, is_active, assigned_driver_id
    `, [model, registration, category]);
    return res.status(201).json({ success: true, vehicle: result.rows[0] });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ message: "That registration number is already in the GoTrip fleet." });
    console.error("ADMIN FLEET CREATE ERROR:", error.message);
    return res.status(500).json({ message: "Unable to add this fleet vehicle." });
  }
});

router.patch("/fleet-vehicles/:id", ...adminAccess, async (req, res) => {
  const model = String(req.body?.model || "").trim();
  const registration = String(req.body?.registration || "").trim().toUpperCase();
  const category = String(req.body?.category || "").trim();
  const assignedDriverId = req.body?.assignedDriverId == null || req.body.assignedDriverId === "" ? null : Number(req.body.assignedDriverId);
  const isActive = req.body?.isActive !== false;
  if (!model || !registration || !category || model.length > 100 || registration.length > 30 || category.length > 40) {
    return res.status(400).json({ message: "Vehicle model, registration, and category are required." });
  }
  if (assignedDriverId !== null && (!Number.isInteger(assignedDriverId) || assignedDriverId < 1)) return res.status(400).json({ message: "Choose a valid driver." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const currentVehicle = await client.query("SELECT assigned_driver_id FROM public.fleet_vehicles WHERE id = $1 FOR UPDATE", [req.params.id]);
    if (!currentVehicle.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Fleet vehicle not found." }); }
    if (isActive && assignedDriverId !== null && currentVehicle.rows[0].assigned_driver_id && String(currentVehicle.rows[0].assigned_driver_id) !== String(assignedDriverId)) {
      await client.query("ROLLBACK");
      return res.status(409).json({ message: "This GoTrip vehicle is assigned to another driver. Unassign it before reassigning." });
    }
    if (isActive && assignedDriverId !== null) {
      const driver = await client.query("SELECT id FROM public.users WHERE id = $1 AND role = 'driver'", [assignedDriverId]);
      if (!driver.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Driver account not found." }); }
      await client.query("UPDATE public.fleet_vehicles SET assigned_driver_id = NULL WHERE assigned_driver_id = $1 AND id <> $2", [assignedDriverId, req.params.id]);
    }
    const result = await client.query(`
      UPDATE public.fleet_vehicles
      SET model = $1, registration = $2, category = $3, is_active = $4,
          assigned_driver_id = CASE WHEN $4 THEN $5 ELSE NULL END, updated_at = CURRENT_TIMESTAMP
      WHERE id = $6
      RETURNING id, model, registration, category, is_active, assigned_driver_id
    `, [model, registration, category, isActive, assignedDriverId, req.params.id]);
    if (!result.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Fleet vehicle not found." }); }
    await client.query("COMMIT");
    return res.json({ success: true, vehicle: result.rows[0] });
  } catch (error) {
    if (client) { try { await client.query("ROLLBACK"); } catch {} }
    if (error.code === "23505") return res.status(409).json({ message: "That registration number is already in the GoTrip fleet, or this driver already has a vehicle." });
    console.error("ADMIN FLEET UPDATE ERROR:", error.message);
    return res.status(500).json({ message: "Unable to update this fleet vehicle." });
  } finally { client?.release(); }
});

router.patch("/drivers/:driverId/vehicle", ...adminAccess, async (req, res) => {
  const vehicleId = req.body?.vehicleId == null || req.body.vehicleId === "" ? null : Number(req.body.vehicleId);
  if (vehicleId !== null && (!Number.isInteger(vehicleId) || vehicleId < 1)) return res.status(400).json({ message: "Choose a valid GoTrip vehicle." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const driver = await client.query("SELECT id FROM public.users WHERE id = $1 AND role = 'driver'", [req.params.driverId]);
    if (!driver.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Driver account not found." }); }
    let targetVehicle = null;
    if (vehicleId !== null) {
      targetVehicle = await client.query("SELECT id, assigned_driver_id FROM public.fleet_vehicles WHERE id = $1 AND is_active = TRUE FOR UPDATE", [vehicleId]);
      if (!targetVehicle.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Active GoTrip vehicle not found." }); }
      if (targetVehicle.rows[0].assigned_driver_id && String(targetVehicle.rows[0].assigned_driver_id) !== String(req.params.driverId)) {
        await client.query("ROLLBACK");
        return res.status(409).json({ message: "This GoTrip vehicle is assigned to another driver." });
      }
    }
    await client.query("UPDATE public.fleet_vehicles SET assigned_driver_id = NULL, updated_at = CURRENT_TIMESTAMP WHERE assigned_driver_id = $1", [req.params.driverId]);
    if (vehicleId !== null) await client.query("UPDATE public.fleet_vehicles SET assigned_driver_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", [req.params.driverId, vehicleId]);
    await client.query("COMMIT");
    return res.json({ success: true });
  } catch (error) {
    if (client) { try { await client.query("ROLLBACK"); } catch {} }
    if (error.code === "23505") return res.status(409).json({ message: "This GoTrip vehicle is assigned to another driver." });
    console.error("ADMIN DRIVER VEHICLE ASSIGNMENT ERROR:", error.message);
    return res.status(500).json({ message: "Unable to assign the GoTrip vehicle." });
  } finally { client?.release(); }
});

router.patch("/bookings/:id/driver", ...adminAccess, async (req, res) => {
  const driverId = Number(req.body?.driverId);
  if (!Number.isInteger(driverId) || driverId < 1) return res.status(400).json({ message: "Choose a valid driver." });
  try {
    const result = await pool.query(`
      UPDATE public.bookings b
      SET assigned_driver_id = $1, driver_status = 'offered'
      WHERE b.id = $2 AND b.status = 'confirmed'
        AND b.driver_status NOT IN ('started', 'completed', 'cancelled')
        AND b.driver_cancel_request_status <> 'pending'
        AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = $1 AND u.role = 'driver')
      RETURNING b.*
    `, [driverId, req.params.id]);
    if (!result.rows.length) return res.status(409).json({ message: "Only confirmed, unfinished bookings can be assigned to a driver." });
    return res.json({ success: true, booking: omitPickupOtpSecrets(result.rows[0]) });
  } catch (error) {
    console.error("ADMIN DRIVER ASSIGNMENT ERROR:", error.message);
    return res.status(500).json({ message: "Unable to assign this booking." });
  }
});

router.patch("/bookings/:id/driver-cancellation", ...adminAccess, async (req, res) => {
  const decision = String(req.body?.decision || "").toLowerCase();
  if (!["approved", "rejected"].includes(decision)) return res.status(400).json({ message: "Choose approve or reject." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(`
      UPDATE public.bookings
      SET driver_cancel_request_status = $1::text,
          driver_status = CASE WHEN $1::text = 'approved' THEN 'cancelled' ELSE driver_status END,
          status = CASE WHEN $1::text = 'approved' THEN 'cancelled' ELSE status END
      WHERE id = $2 AND driver_cancel_request_status = 'pending'
      RETURNING *
    `, [decision, req.params.id]);
    if (!result.rows.length) {
      await client.query("ROLLBACK");
      return res.status(409).json({ message: "There is no pending driver cancellation request for this booking." });
    }
    const booking = result.rows[0];
    let refundPending = false;
    if (decision === "approved") {
      const refund = await client.query(`
        UPDATE public.payment_verifications
        SET refund_status = 'pending', refund_amount = amount, refund_requested_at = CURRENT_TIMESTAMP
        WHERE id = (
          SELECT id FROM public.payment_verifications
          WHERE booking_id = $1 AND status = 'verified'
          ORDER BY created_at DESC LIMIT 1
        ) AND refund_status <> 'processed'
        RETURNING id
      `, [booking.id]);
      refundPending = refund.rows.length > 0;
      await client.query(`
        INSERT INTO public.notifications (user_id, title, message, is_read, created_at)
        VALUES ($1, 'Booking cancelled by GoTrip', $2, FALSE, CURRENT_TIMESTAMP)
      `, [booking.user_id, `Your booking ${booking.booking_reference} was cancelled after a driver cancellation request was reviewed by GoTrip Support.`]);
    }
    await client.query("COMMIT");
    if (decision === "approved") void notifyBookingCustomer(booking, {
      subject: `GoTrip booking cancelled · ${booking.booking_reference}`,
      title: "Your booking was cancelled by GoTrip",
      intro: `Your booking ${booking.booking_reference} was cancelled after a driver requested support. We’re sorry for the disruption.${refundPending ? " Your verified payment is marked for refund; GoTrip will process it and send a separate confirmation." : " No verified payment was recorded, so no refund is due."}`,
      statusLabel: "Booking status",
      statusValue: "cancelled",
    });
    return res.json({ success: true, booking, decision });
  } catch (error) {
    if (client) { try { await client.query("ROLLBACK"); } catch {} }
    console.error("ADMIN DRIVER CANCELLATION REVIEW ERROR:", {
      code: error.code,
      message: error.message,
      constraint: error.constraint,
      detail: error.detail,
      table: error.table,
      column: error.column,
    });
    if (error.code === "23514") return res.status(409).json({ message: "The database is missing the latest driver cancellation status rule. Apply 20261216_driver_privacy_documents.sql, then retry." });
    if (error.code === "42703") return res.status(503).json({ message: "The database is missing refund or driver-cancellation fields. Apply the latest booking and refund migrations, then retry." });
    return res.status(500).json({ message: "Unable to review the driver cancellation request." });
  } finally { client?.release(); }
});

router.get("/drivers/:driverId/documents", ...adminAccess, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT document_type, file_name, mime_type, file_size, review_status, uploaded_at
      FROM public.driver_documents WHERE driver_id = $1 ORDER BY document_type
    `, [req.params.driverId]);
    return res.json(result.rows);
  } catch (error) {
    console.error("ADMIN DRIVER DOCUMENT LIST ERROR:", error.message);
    return res.status(500).json({ message: "Unable to load driver documents." });
  }
});

router.get("/drivers/:driverId/documents/:type", ...adminAccess, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT file_name, mime_type, encrypted_content, encryption_iv, encryption_tag
      FROM public.driver_documents WHERE driver_id = $1 AND document_type = $2
    `, [req.params.driverId, req.params.type]);
    if (!result.rows.length) return res.status(404).json({ message: "Driver document not found." });
    const document = result.rows[0];
    res.setHeader("Content-Type", document.mime_type);
    res.setHeader("Content-Disposition", `attachment; filename="${String(document.file_name).replace(/[\"\r\n]/g, "_")}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.send(decryptDriverDocument(document));
  } catch (error) {
    console.error("ADMIN DRIVER DOCUMENT DOWNLOAD ERROR:", error.message);
    return res.status(error.statusCode || 500).json({ message: error.statusCode ? error.message : "Unable to download driver document." });
  }
});

router.patch("/drivers/:driverId/documents/:type/review", ...adminAccess, async (req, res) => {
  const reviewStatus = String(req.body?.reviewStatus || "").toLowerCase();
  if (!["approved", "rejected"].includes(reviewStatus)) return res.status(400).json({ message: "Choose approved or rejected." });
  try {
    const result = await pool.query(`
      UPDATE public.driver_documents SET review_status = $1
      WHERE driver_id = $2 AND document_type = $3
      RETURNING document_type, file_name, file_size, review_status, uploaded_at
    `, [reviewStatus, req.params.driverId, req.params.type]);
    if (!result.rows.length) return res.status(404).json({ message: "Driver document not found." });
    return res.json({ success: true, document: result.rows[0] });
  } catch (error) {
    console.error("ADMIN DRIVER DOCUMENT REVIEW ERROR:", error.message);
    return res.status(500).json({ message: "Unable to update document review status." });
  }
});

router.get("/bookings", ...adminAccess, async (req, res) => {
  try {
    await processExpiredBookings();
    const result = await pool.query(
      `
      SELECT
        b.*,
        u.name AS customer_name,
        u.email,
        u.mobile,
        d.name AS driver_name,
        pv.id AS payment_id,
        pv.transaction_ref,
        pv.upi_id,
        pv.amount AS advance_amount,
        pv.status AS payment_status,
        pv.created_at AS payment_created_at,
        pv.refund_status,
        pv.refund_amount,
        pv.refund_requested_at,
        pv.refund_processed_at
      FROM bookings b
      LEFT JOIN users u
        ON b.user_id = u.id
      LEFT JOIN public.users d
        ON b.assigned_driver_id = d.id
      LEFT JOIN LATERAL (
        SELECT *
        FROM payment_verifications
        WHERE booking_id = b.id
        ORDER BY created_at DESC
        LIMIT 1
      ) pv ON TRUE
      ORDER BY b.created_at DESC
      `
    );

    return res.status(200).json(result.rows.map(omitPickupOtpSecrets));

  } catch (error) {
    console.error("ADMIN BOOKINGS ERROR:", error);

    return res.status(500).json({
      message: "Server error while fetching bookings.",
    });
  }
});

// ========================================
// GET PAYMENT DETAILS FOR ONE BOOKING
// GET /api/admin/bookings/:id/payment
// ========================================

router.get(
  "/bookings/:id/payment",
  ...adminAccess,
  async (req, res) => {
    try {
      const { id } = req.params;

      const result = await pool.query(
        `
        SELECT
          pv.*,
          b.booking_reference,
          b.total_fare,
          b.from_location,
          b.to_location,
          u.name AS customer_name,
          u.email,
          u.mobile
        FROM payment_verifications pv
        JOIN bookings b
          ON pv.booking_id = b.id
        LEFT JOIN users u
          ON pv.user_id = u.id
        WHERE pv.booking_id = $1
        ORDER BY pv.created_at DESC
        LIMIT 1
        `,
        [id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          message: "Payment details not found for this booking.",
        });
      }

      return res.status(200).json(result.rows[0]);

    } catch (error) {
      console.error("ADMIN PAYMENT FETCH ERROR:", error);

      return res.status(500).json({
        message: "Unable to fetch payment details.",
      });
    }
  }
);

// Mark an already-transferred manual UPI refund as processed.
router.patch("/bookings/:id/refund-status", ...adminAccess, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const paymentResult = await client.query(`
      SELECT pv.*, b.user_id, b.booking_reference, b.from_location, b.to_location
      FROM payment_verifications pv
      JOIN bookings b ON b.id = pv.booking_id
      WHERE pv.booking_id = $1
      ORDER BY pv.created_at DESC, pv.id DESC
      LIMIT 1
      FOR UPDATE OF pv
    `, [req.params.id]);
    if (!paymentResult.rows.length) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Payment record not found for this booking." });
    }
    const payment = paymentResult.rows[0];
    const refundReference = String(req.body?.refundReference || "").trim();
    if (!refundReference || refundReference.length > 100) {
      await client.query("ROLLBACK");
      return res.status(400).json({ message: "Enter the refund transfer UTR or reference (up to 100 characters)." });
    }
    if (payment.refund_status !== "pending") {
      await client.query("ROLLBACK");
      return res.status(409).json({ message: "There is no pending refund to mark as processed." });
    }
    const updated = await client.query(`
      UPDATE payment_verifications
      SET refund_status = 'processed',
          refund_processed_at = CURRENT_TIMESTAMP,
          refund_reference = $2,
          status = 'verified'
      WHERE id = $1
      RETURNING *
    `, [payment.id, refundReference]);
    await client.query(`
      INSERT INTO notifications (user_id, title, message, is_read, created_at)
      VALUES ($1, 'Refund processed', $2, FALSE, CURRENT_TIMESTAMP)
    `, [payment.user_id, `GoTrip has processed your full refund of ₹${Number(payment.refund_amount || payment.amount).toLocaleString("en-IN")} for booking ${payment.booking_reference}. Your UPI or bank provider may take additional time to display the credit.`]);
    const customerResult = await client.query("SELECT name, email FROM users WHERE id = $1", [payment.user_id]);
    await client.query("COMMIT");

    const customer = customerResult.rows[0];
    const amount = Number(payment.refund_amount || payment.amount).toLocaleString("en-IN");
    const processedAt = formatRefundDate(updated.rows[0].refund_processed_at);
    const intro = `Dear ${customer?.name || "traveller"}, GoTrip has processed your full refund of ₹${amount} to your original payment method.`;
    const rows = [
      { label: "Booking reference", value: payment.booking_reference },
      { label: "Route", value: `${shortPlaceName(payment.from_location)} → ${shortPlaceName(payment.to_location)}` },
      { label: "Refund amount", value: `₹${amount}` },
      { label: "Refund status", value: "Processed" },
      { label: "Refund date", value: processedAt },
      { label: "Refund ID / UTR", value: refundReference },
    ];
    const note = "The refund transfer has been marked processed by GoTrip. Your UPI or bank provider may take 3–5 business days to display the credit. Please contact us if it has not arrived after that period.";
    if (customer?.email) {
      void sendEmailSafely({
        to: customer.email,
        subject: `GoTrip refund processed · ${payment.booking_reference}`,
        text: renderNoticeText({ intro, rows, note }),
        html: renderNoticeEmail({ label: "Refund update", title: "Your full refund has been processed", intro, rows, note }),
      }, "Refund processed email");
    }
    return res.status(200).json({ success: true, message: "Refund marked as processed.", payment: updated.rows[0] });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    console.error("ADMIN REFUND STATUS ERROR:", error.message);
    return res.status(500).json({ message: "Unable to update refund status." });
  } finally {
    client.release();
  }
});

// ========================================
// UPDATE PAYMENT VERIFICATION STATUS
// PATCH /api/admin/bookings/:id/payment-status
// ========================================

router.patch(
  "/bookings/:id/payment-status",
  ...adminAccess,
  async (req, res) => {
    const { status } = req.body;

    const normalizedStatus = String(status || "")
      .trim()
      .toLowerCase();

    if (!["verified", "rejected"].includes(normalizedStatus)) {
      return res.status(400).json({
        message: "Payment status must be verified or rejected.",
      });
    }

    let client;

    try {
      client = await pool.connect();

      await client.query("BEGIN");

      // Lock the latest payment record for this booking.

      const paymentResult = await client.query(
        `
        SELECT *
        FROM payment_verifications
        WHERE booking_id = $1
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE
        `,
        [req.params.id]
      );

      if (paymentResult.rows.length === 0) {
        await client.query("ROLLBACK");

        return res.status(404).json({
          message: "Payment verification record not found.",
        });
      }

      const payment = paymentResult.rows[0];

      if (payment.status !== "pending") {
        await client.query("ROLLBACK");

        return res.status(409).json({
          message: `Payment has already been marked as ${payment.status}.`,
        });
      }

      // Update payment verification.

      const updatedPayment = await client.query(
        `
        UPDATE payment_verifications
        SET status = $1
        WHERE id = $2
        RETURNING *
        `,
        [normalizedStatus, payment.id]
      );

      // Get booking details.

      const bookingResult = await client.query(
        `
        SELECT *
        FROM bookings
        WHERE id = $1
        FOR UPDATE
        `,
        [payment.booking_id]
      );

      if (bookingResult.rows.length === 0) {
        throw new Error("Associated booking not found.");
      }

      const booking = bookingResult.rows[0];

      // Notify customer.

      const notificationMessage =
        normalizedStatus === "verified"
          ? `Your payment for booking ${booking.booking_reference} has been verified.`
          : `Your payment for booking ${booking.booking_reference} was rejected. Please contact GoTrip support.`;

      await client.query(
        `
        INSERT INTO notifications
        (
          user_id,
          title,
          message,
          is_read,
          created_at
        )
        VALUES ($1, $2, $3, FALSE, CURRENT_TIMESTAMP)
        `,
        [
          booking.user_id,
          normalizedStatus === "verified"
            ? "Payment Verified"
            : "Payment Rejected",
          notificationMessage,
        ]
      );

      await client.query("COMMIT");

      void notifyBookingCustomer(booking, {
        subject: `GoTrip payment ${normalizedStatus} · ${booking.booking_reference}`,
        title: normalizedStatus === "verified" ? "Payment verified" : "Payment needs attention",
        intro: normalizedStatus === "verified"
          ? "Your advance payment has been verified and your booking can proceed."
          : "Your advance payment could not be verified. Please contact GoTrip support for help.",
        statusLabel: "Payment status",
        statusValue: normalizedStatus,
      });

      return res.status(200).json({
        success: true,
        message: `Payment ${normalizedStatus} successfully.`,
        payment: updatedPayment.rows[0],
      });

    } catch (error) {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("PAYMENT ROLLBACK ERROR:", rollbackError);
        }
      }

      console.error("ADMIN PAYMENT UPDATE ERROR:", error);

      return res.status(500).json({
        message: "Unable to update payment status.",
      });

    } finally {
      if (client) {
        client.release();
      }
    }
  }
);

// ========================================
// UPDATE BOOKING STATUS
// PATCH /api/admin/bookings/:id/status
// ========================================

router.patch(
  "/bookings/:id/status",
  ...adminAccess,
  async (req, res) => {
    try {
      const normalizedStatus = String(req.body.status || "")
        .trim()
        .toLowerCase();

      const allowedStatuses = [
        "pending",
        "confirmed",
        "cancelled",
        "completed",
      ];

      if (!allowedStatuses.includes(normalizedStatus)) {
        return res.status(400).json({
          message: "Invalid booking status.",
          allowedStatuses,
        });
      }

      const pickupOtp = normalizedStatus === "confirmed" ? createPickupOtp() : null;

      const result = await pool.query(
        `
        UPDATE bookings
        SET status = $1::varchar,
            pickup_otp_hash = CASE WHEN $1::varchar = 'confirmed'::varchar THEN $2::text WHEN $1::varchar = 'cancelled'::varchar THEN NULL ELSE pickup_otp_hash END,
            pickup_otp_sent_at = CASE WHEN $1::varchar = 'confirmed'::varchar THEN CURRENT_TIMESTAMP WHEN $1::varchar = 'cancelled'::varchar THEN NULL ELSE pickup_otp_sent_at END,
            pickup_otp_verified_at = CASE WHEN $1::varchar IN ('confirmed'::varchar, 'cancelled'::varchar) THEN NULL ELSE pickup_otp_verified_at END,
            pickup_otp_attempts = CASE WHEN $1::varchar IN ('confirmed'::varchar, 'cancelled'::varchar) THEN 0 ELSE pickup_otp_attempts END
        WHERE id = $3
        RETURNING *
        `,
        [normalizedStatus, pickupOtp?.hash || null, req.params.id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          message: "Booking not found.",
        });
      }

      const booking = result.rows[0];

      await pool.query(
        `
        INSERT INTO notifications
        (
          user_id,
          title,
          message,
          is_read,
          created_at
        )
        VALUES ($1, $2, $3, FALSE, CURRENT_TIMESTAMP)
        `,
        [
          booking.user_id,
          `Booking ${normalizedStatus.toUpperCase()}`,
          `Your booking reference ${booking.booking_reference} has been ${normalizedStatus} by GoTrip.`,
        ]
      );

      void notifyBookingCustomer(booking, {
        subject: `GoTrip booking ${normalizedStatus} · ${booking.booking_reference}`,
        title: `Your booking is ${normalizedStatus}`,
        intro: `Your booking reference ${booking.booking_reference} has been ${normalizedStatus} by GoTrip.`,
        statusLabel: "Booking status",
        statusValue: normalizedStatus,
        pickupOtp: pickupOtp?.code,
      });

      return res.status(200).json({
        success: true,
        message: "Booking status updated successfully.",
        booking: omitPickupOtpSecrets(booking),
      });

    } catch (error) {
      console.error("ADMIN BOOKING STATUS ERROR:", error);

      return res.status(500).json({
        message: "Server error while updating booking status.",
      });
    }
  }
);

// ========================================
// UPDATE VEHICLE PRICING
// PUT/PATCH /api/admin/pricing/:id
// ========================================

async function updatePricing(req, res) {
  try {
    const ratePerKm = Number(req.body.ratePerKm);

    if (!Number.isFinite(ratePerKm) || ratePerKm <= 0) {
      return res.status(400).json({
        message: "A valid rate per KM is required.",
      });
    }

    const result = await pool.query(
      `
      UPDATE pricing
      SET rate_per_km = $1
      WHERE id = $2
      RETURNING *
      `,
      [ratePerKm, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Pricing tier not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Pricing updated successfully.",
      pricing: result.rows[0],
    });

  } catch (error) {
    console.error("ADMIN PRICING UPDATE ERROR:", error);

    return res.status(500).json({
      message: "Server error while updating pricing.",
    });
  }
}

router.put("/pricing/:id", ...adminAccess, updatePricing);
router.patch("/pricing/:id", ...adminAccess, updatePricing);

// ========================================
// GET SUPPORT DATA AND FEEDBACK
// GET /api/admin/support-data
// ========================================

router.get(
  "/support-data",
  ...adminAccess,
  async (req, res) => {
    try {
      const [feedbackResult, ticketsResult] = await Promise.all([
        pool.query(
          `
          SELECT *
          FROM customer_feedback
          ORDER BY created_at DESC
          `
        ),

        pool.query(
          `
          SELECT *
          FROM support_tickets
          ORDER BY created_at DESC
          `
        ),
      ]);

      return res.status(200).json({
        feedback: feedbackResult.rows,
        tickets: ticketsResult.rows,
      });

    } catch (error) {
      console.error("ADMIN SUPPORT DATA ERROR:", error);

      return res.status(500).json({
        message: "Server error while fetching support data.",
      });
    }
  }
);

// ========================================
// UPDATE SUPPORT TICKET STATUS
// PATCH /api/admin/tickets/:id/status
// ========================================

router.patch(
  "/tickets/:id/status",
  ...adminAccess,
  async (req, res) => {
    try {
      const normalizedStatus = String(req.body.status || "")
        .trim()
        .toLowerCase();

      const allowedStatuses = [
        "open",
        "in_progress",
        "resolved",
        "closed",
      ];

      if (!allowedStatuses.includes(normalizedStatus)) {
        return res.status(400).json({
          message: "Invalid support ticket status.",
          allowedStatuses,
        });
      }

      const result = await pool.query(
        `
        UPDATE support_tickets
        SET status = $1
        WHERE id = $2
        RETURNING *
        `,
        [normalizedStatus, req.params.id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          message: "Support ticket not found.",
        });
      }

      const ticket = result.rows[0];

      if (ticket.user_id) {
        await pool.query(
          `
          INSERT INTO notifications
          (
            user_id,
            title,
            message,
            is_read,
            created_at
          )
          VALUES ($1, $2, $3, FALSE, CURRENT_TIMESTAMP)
          `,
          [
            ticket.user_id,
            "Support Ticket Updated",
            `Your support ticket regarding "${ticket.subject}" is now marked as ${normalizedStatus}.`,
          ]
        );
      }

      void notifyTicketCustomer(ticket, {
        subject: normalizedStatus === "resolved"
          ? `GoTrip Support: Ticket TK-${ticket.id} resolved`
          : `GoTrip Support: Update for ticket TK-${ticket.id}`,
        title: normalizedStatus === "resolved"
          ? "Your support request has been resolved"
          : "An update to your support request",
        intro: normalizedStatus === "resolved"
          ? "Our team has marked your support request as resolved. The details are included below. If you still need help, reply to this email and we’ll be glad to assist."
          : `Our team has updated your support request. Its current status is ${normalizedStatus.replaceAll("_", " ")}.`,
      });

      return res.status(200).json({
        success: true,
        message: "Ticket status updated successfully.",
        ticket,
      });

    } catch (error) {
      console.error("ADMIN TICKET STATUS ERROR:", error);

      return res.status(500).json({
        message: "Server error while updating ticket status.",
      });
    }
  }
);

// ========================================
// RESOLVE SUPPORT TICKET
// PATCH /api/admin/tickets/:id/resolve
// ========================================

router.patch(
  "/tickets/:id/resolve",
  ...adminAccess,
  async (req, res) => {
    try {
      const { resolution } = req.body;

      if (!resolution || !String(resolution).trim()) {
        return res.status(400).json({
          message: "Resolution message is required.",
        });
      }

      const result = await pool.query(
        `
        UPDATE support_tickets
        SET status = 'resolved',
            resolution = $1
        WHERE id = $2
        RETURNING *
        `,
        [String(resolution).trim(), req.params.id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          message: "Support ticket not found.",
        });
      }

      const ticket = result.rows[0];

      if (ticket.user_id) {
        await pool.query(
          `
          INSERT INTO notifications
          (
            user_id,
            title,
            message,
            is_read,
            created_at
          )
          VALUES ($1, $2, $3, FALSE, CURRENT_TIMESTAMP)
          `,
          [
            ticket.user_id,
            `Support Ticket Resolved (#TK-${ticket.id})`,
            `Admin response: ${String(resolution).trim()}`,
          ]
        );
      }

      void notifyTicketCustomer(ticket, {
        subject: `GoTrip Support: Ticket TK-${ticket.id} resolved`,
        title: "Your support request has been resolved",
        intro: "Thank you for contacting GoTrip Support. Our team has reviewed your request and recorded the response below.",
        includeResolution: true,
      });

      return res.status(200).json({
        success: true,
        message: "Ticket response submitted successfully.",
        ticket,
      });

    } catch (error) {
      console.error("ADMIN TICKET RESOLUTION ERROR:", error);

      return res.status(500).json({
        message: "Server error while saving ticket resolution.",
      });
    }
  }
);

export default router;
