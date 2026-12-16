
import express from "express";
import { randomInt } from "crypto";
import pool from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { calculateFare } from "../utils/fare.js";
import { getAppUrl, renderNoticeEmail, renderNoticeText, sendEmail, sendEmailSafely } from "../services/emailService.js";
import { processExpiredBookings } from "../services/bookingLifecycleService.js";
import { splitTravelSchedule } from "../services/travelSchedule.js";

const router = express.Router();
// Matches the existing email OTP flow; entries expire and are removed after use.
const pendingBookingOtps = new Map();
const BOOKING_OTP_EXPIRY_MS = 5 * 60 * 1000;
const BOOKING_OTP_RESEND_MS = 30 * 1000;
const BOOKING_OTP_MAX_ATTEMPTS = 5;

router.post("/request-otp", authenticate, async (req, res) => {
  try {
    if (!req.user?.id) return res.status(401).json({ message: "Please sign in to verify this booking." });
    const { from, to, distanceKm, vehicleType, tripType, travelDate } = req.body || {};
    const tripDirection = String(req.body?.tripDirection || "one_way").trim().toLowerCase();
    if (!from || !to || !vehicleType || !tripType || !travelDate || !Number.isFinite(Number(distanceKm)) || Number(distanceKm) <= 0) {
      return res.status(400).json({ message: "Complete your route, vehicle, date and time before requesting a code." });
    }

    const normalizedTripType = String(tripType).trim().toLowerCase();
    const schedule = splitTravelSchedule(travelDate);
    if (!schedule || !["local", "outstation"].includes(normalizedTripType) || !["one_way", "round_trip"].includes(tripDirection)) {
      return res.status(400).json({ message: "Please choose a valid trip type, date and pickup time." });
    }
    const distance = Number(distanceKm);
    const fareDistance = distance * (tripDirection === "round_trip" ? 2 : 1);
    if (distance > 10000 || fareDistance > 20000) return res.status(400).json({ message: "Please calculate the route again before booking." });

    const userResult = await pool.query("SELECT name, email FROM users WHERE id = $1", [req.user.id]);
    const customer = userResult.rows[0];
    if (!customer?.email) return res.status(400).json({ message: "Add an email address to your account to verify bookings." });

    const key = String(req.user.id);
    const existing = pendingBookingOtps.get(key);
    if (existing && Date.now() < existing.resendAvailableAt) {
      const requestedBooking = {
        ...req.body,
        from: String(from).trim(),
        to: String(to).trim(),
        distanceKm: distance,
        vehicleType: String(vehicleType).trim(),
        tripType: normalizedTripType,
        tripDirection,
        fareDistanceKm: fareDistance,
        travelDate,
      };
      if (JSON.stringify(existing.bookingData) === JSON.stringify(requestedBooking)) {
        return res.status(200).json({
          success: true,
          message: `A booking code was already sent. Check ${customer.email}.`,
          expiresInSeconds: Math.max(0, Math.floor((existing.expiresAt - Date.now()) / 1000)),
          resendAfterSeconds: Math.ceil((existing.resendAvailableAt - Date.now()) / 1000),
        });
      }
      return res.status(429).json({
        message: "Please wait before requesting another booking code.",
        retryAfterSeconds: Math.ceil((existing.resendAvailableAt - Date.now()) / 1000),
      });
    }

    const pricing = await pool.query(`
      SELECT rate_per_km FROM pricing
      WHERE LOWER(vehicle_type) = LOWER($1)
        AND LOWER(trip_type) = LOWER($2)
        AND LOWER(vehicle_type) <> 'sedan'
        AND active = TRUE
      LIMIT 1
    `, [vehicleType, normalizedTripType]);
    if (!pricing.rows.length) return res.status(400).json({ message: `Pricing is unavailable for ${vehicleType}. Please choose another vehicle.` });

    const ratePerKm = Number(pricing.rows[0].rate_per_km);
    const fare = calculateFare(fareDistance, ratePerKm);
    const otp = String(randomInt(100000, 1000000));
    const bookingData = {
      ...req.body,
      from: String(from).trim(),
      to: String(to).trim(),
      distanceKm: distance,
      vehicleType: String(vehicleType).trim(),
      tripType: normalizedTripType,
      tripDirection,
      fareDistanceKm: fareDistance,
      travelDate,
    };
    const expiry = new Date(Date.now() + BOOKING_OTP_EXPIRY_MS);
    const routeLabel = `${bookingData.from} → ${bookingData.to}`;
    const otpIntro = "Use the one-time code below to verify your GoTrip booking request. No advance payment is required.";
    const otpRows = [
      { label: "Verification code", value: otp },
      { label: "Route", value: routeLabel },
      { label: "Vehicle", value: bookingData.vehicleType },
      { label: "Trip type", value: tripDirection === "round_trip" ? "Round trip" : "One way" },
      { label: "Billed distance", value: `${fareDistance.toLocaleString("en-IN")} km` },
      { label: "Fare estimate", value: `₹${fare.toLocaleString("en-IN")}` },
    ];

    await sendEmail({
      to: customer.email,
      subject: "GoTrip booking verification code",
      text: renderNoticeText({
        intro: otpIntro,
        rows: otpRows,
        note: "This code expires in 5 minutes. For your security, never share it with anyone. If you did not request this code, you can ignore this email.",
      }),
      html: renderNoticeEmail({
        label: "Booking verification",
        title: "Confirm your ride request",
        intro: otpIntro,
        rows: otpRows,
        note: "This code expires in 5 minutes. Never share it with anyone.",
      }),
    });

    pendingBookingOtps.set(key, {
      otp,
      bookingData,
      expiresAt: expiry.getTime(),
      resendAvailableAt: Date.now() + BOOKING_OTP_RESEND_MS,
      attempts: 0,
    });
    return res.status(200).json({
      success: true,
      message: `A 6-digit code was sent to ${customer.email}.`,
      expiresInSeconds: Math.floor(BOOKING_OTP_EXPIRY_MS / 1000),
      resendAfterSeconds: Math.floor(BOOKING_OTP_RESEND_MS / 1000),
    });
  } catch (error) {
    console.error("BOOKING OTP REQUEST ERROR:", error.message);
    return res.status(500).json({ message: "Could not send the booking code. Check your email settings and try again." });
  }
});

// ========================================
// CREATE BOOKING
// POST /api/bookings
// ========================================

router.post("/", authenticate, async (req, res) => {
  try {
    const key = String(req.user?.id || "");
    const pending = pendingBookingOtps.get(key);
    if (!pending) return res.status(400).json({ message: "Request a booking verification code first." });
    if (Date.now() > pending.expiresAt) {
      pendingBookingOtps.delete(key);
      return res.status(400).json({ message: "The booking code expired. Request a new one." });
    }
    pending.attempts += 1;
    if (pending.attempts > BOOKING_OTP_MAX_ATTEMPTS) {
      pendingBookingOtps.delete(key);
      return res.status(429).json({ message: "Too many incorrect attempts. Request a new booking code." });
    }
    if (String(req.body?.otp || "").trim() !== pending.otp) {
      return res.status(400).json({ message: "That code doesn’t match. Check your email and try again." });
    }

    const {
      from,
      fromLat,
      fromLng,
      to,
      toLat,
      toLng,
      distanceKm,
      vehicleType,
      tripType,
      tripDirection = "one_way",
      travelDate,
    } = pending.bookingData;

    // 1. VALIDATE USER

    if (!req.user || !req.user.id) {
      return res.status(401).json({
        message: "Unauthorized. Please login again.",
      });
    }

    // 2. VALIDATE REQUIRED FIELDS

    if (
      !from ||
      !to ||
      distanceKm === undefined ||
      distanceKm === null ||
      !vehicleType ||
      !tripType
    ) {
      return res.status(400).json({
        message: "Missing booking information.",
      });
    }

    const schedule = travelDate ? splitTravelSchedule(travelDate) : null;
    if (travelDate && !schedule) {
      return res.status(400).json({ message: "Please provide a valid travel date and time." });
    }

    // 3. VALIDATE TRIP TYPE

    const normalizedTripType = String(tripType)
      .trim()
      .toLowerCase();
    const normalizedTripDirection = String(tripDirection || "one_way").trim().toLowerCase();

    if (!["local", "outstation"].includes(normalizedTripType) || !["one_way", "round_trip"].includes(normalizedTripDirection)) {
      return res.status(400).json({
        message: "Invalid trip type. Select local or outstation.",
      });
    }

    // 4. VALIDATE DISTANCE

    const numericDistance = Number(distanceKm);

    if (
      !Number.isFinite(numericDistance) ||
      numericDistance <= 0 ||
      numericDistance > 10000
    ) {
      return res.status(400).json({
        message: "Invalid distance. Please calculate the route again.",
      });
    }

    // 5. GET ACTIVE VEHICLE PRICING

    const pricing = await pool.query(
      `
      SELECT rate_per_km
      FROM pricing
      WHERE LOWER(vehicle_type) = LOWER($1)
        AND LOWER(trip_type) = LOWER($2)
        AND LOWER(vehicle_type) <> 'sedan'
        AND active = TRUE
      LIMIT 1
      `,
      [vehicleType, normalizedTripType]
    );

    if (pricing.rows.length === 0) {
      return res.status(400).json({
        message: `Vehicle pricing unavailable for ${vehicleType} (${normalizedTripType}).`,
      });
    }

    const rate = Number(pricing.rows[0].rate_per_km);

    if (!Number.isFinite(rate) || rate <= 0) {
      return res.status(400).json({
        message: "Invalid vehicle pricing configuration.",
      });
    }

    // 6. CALCULATE FARE

    const fareDistance = numericDistance * (normalizedTripDirection === "round_trip" ? 2 : 1);
    if (fareDistance > 20000) {
      return res.status(400).json({ message: "This trip distance exceeds the booking limit." });
    }
    const fare = calculateFare(fareDistance, rate);

    if (!Number.isFinite(fare) || fare <= 0) {
      return res.status(400).json({
        message: "Unable to calculate booking fare.",
      });
    }

    // 7. GENERATE BOOKING REFERENCE

    const reference =
      "GT-" +
      Date.now() +
      "-" +
      Math.floor(Math.random() * 1000);

    // 8. INSERT BOOKING INTO DATABASE

    const result = await pool.query(
      `
      INSERT INTO bookings
      (
        booking_reference,
        user_id,
        from_location,
        from_lat,
        from_lng,
        to_location,
        to_lat,
        to_lng,
        distance_km,
        fare_distance_km,
        trip_direction,
        vehicle_type,
        rate_per_km,
        total_fare,
        travel_date,
        travel_time,
        status
      )
      VALUES
      (
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        $9,
        $10,
        $11,
        $12,
        $13,
        $14,
        $15,
        $16,
        $17
      )
      RETURNING *
      `,
      [
        reference,
        req.user.id,
        from,
        fromLat ?? null,
        fromLng ?? null,
        to,
        toLat ?? null,
        toLng ?? null,
        numericDistance,
        fareDistance,
        normalizedTripDirection,
        vehicleType,
        rate,
        fare,
        schedule?.date || null,
        schedule?.time || null,
        "pending",
      ]
    );

    const booking = result.rows[0];
    pendingBookingOtps.delete(key);
    let customer = null;
    try {
      const customerResult = await pool.query("SELECT name, email FROM users WHERE id = $1", [req.user.id]);
      customer = customerResult.rows[0] || null;
    } catch (error) {
      console.error("Booking confirmation address lookup failed:", error.message);
    }
    const rows = [
      { label: "Booking reference", value: booking.booking_reference },
      { label: "Route", value: `${from} → ${to}` },
      { label: "Pickup", value: schedule ? `${schedule.date}${schedule.time ? ` · ${schedule.time.slice(0, 5)}` : ""} (India time)` : "To be confirmed" },
      { label: "Trip type", value: normalizedTripDirection === "round_trip" ? "Round trip" : "One way" },
      { label: "Vehicle", value: vehicleType },
      { label: "Billed distance", value: `${fareDistance.toLocaleString("en-IN")} km` },
      { label: "Fare estimate", value: `₹${fare.toLocaleString("en-IN")}` },
    ];
    const intro = `Hi ${customer?.name || "traveller"}, your GoTrip booking request has been received.`;
    const text = renderNoticeText({ intro, rows, note: "We’ll email you when your booking status changes." });
    if (customer?.email) {
      void sendEmailSafely({
        to: customer.email,
        subject: `GoTrip booking received · ${booking.booking_reference}`,
        text,
        html: renderNoticeEmail({ label: "Booking update", title: "Your ride request is received", intro, rows, note: "We’ll email you when your booking status changes." }),
      }, "Booking confirmation");
    }
    const supportEmail = process.env.SUPPORT_EMAIL?.trim();
    if (supportEmail) {
      void sendEmailSafely({
        to: supportEmail,
        subject: `New GoTrip booking · ${booking.booking_reference}`,
        text,
        html: renderNoticeEmail({ label: "GoTrip operations", title: "New booking request", intro, rows }),
      }, "New booking alert");
    }

    // 9. SUCCESS RESPONSE

    return res.status(201).json({
      message: "Booking created successfully",
      booking,
      pricing: {
        tripType: normalizedTripType,
        tripDirection: normalizedTripDirection,
        ratePerKm: rate,
        distanceKm: numericDistance,
        fareDistanceKm: fareDistance,
        totalFare: fare,
      },
    });

  } catch (error) {
    console.error("=================================");
    console.error("BOOKING CREATION ERROR");
    console.error("Message:", error.message);
    console.error("Code:", error.code);
    console.error("Detail:", error.detail);
    console.error("=================================");

    return res.status(500).json({
      message: "Booking failed",
      error:
        process.env.NODE_ENV === "development"
          ? error.message
          : undefined,
    });
  }
});

// ========================================
// MY BOOKINGS
// GET /api/bookings/my
// ========================================

router.get("/my", authenticate, async (req, res) => {
  try {
    await processExpiredBookings();
    // 1. VALIDATE USER

    if (!req.user || !req.user.id) {
      return res.status(401).json({
        message: "Unauthorized. Please login again.",
      });
    }

    // 2. FETCH USER BOOKINGS

    const result = await pool.query(
      `
      SELECT *
      FROM bookings
      WHERE user_id = $1
      ORDER BY created_at DESC
      `,
      [req.user.id]
    );

    // 3. SUCCESS RESPONSE

    return res.status(200).json(result.rows.map(({ pickup_otp_hash, pickup_otp_attempts, ...booking }) => booking));

  } catch (error) {
    console.error("MY BOOKINGS ERROR:", error);

    return res.status(500).json({
      message: "Unable to load bookings",
      error:
        process.env.NODE_ENV === "development"
          ? error.message
          : undefined,
    });
  }
});

// ========================================
// CUSTOMER CANCEL BOOKING
// PATCH /api/bookings/:id/cancel
// ========================================

router.patch("/:id/cancel", authenticate, async (req, res) => {
  let client;

  try {
    if (!req.user?.id) {
      return res.status(401).json({ message: "Please sign in to cancel this booking." });
    }

    const cancellationReason = String(req.body?.reason || "").trim();
    if (cancellationReason.length < 5 || cancellationReason.length > 500) {
      return res.status(400).json({ message: "Please enter a cancellation reason between 5 and 500 characters." });
    }

    client = await pool.connect();
    await client.query("BEGIN");

    const bookingResult = await client.query(
      `SELECT * FROM bookings WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [req.params.id, req.user.id]
    );
    if (!bookingResult.rows.length) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Booking not found." });
    }

    const booking = bookingResult.rows[0];
    const currentStatus = String(booking.status || "pending").toLowerCase();
    if (!["pending", "confirmed"].includes(currentStatus)) {
      await client.query("ROLLBACK");
      return res.status(409).json({ message: `This booking cannot be cancelled because it is ${currentStatus}.` });
    }

    const updatedResult = await client.query(
      `UPDATE bookings
       SET status = 'cancelled', pickup_otp_hash = NULL, pickup_otp_sent_at = NULL
       WHERE id = $1 RETURNING *`,
      [booking.id]
    );
    const updatedBooking = updatedResult.rows[0];

    await client.query(
      `INSERT INTO notifications (user_id, title, message, is_read, created_at)
       VALUES ($1, $2, $3, FALSE, CURRENT_TIMESTAMP)`,
      [req.user.id, "Booking cancelled", `Your booking ${booking.booking_reference} has been cancelled at your request. Reason: ${cancellationReason}`]
    );

    const userResult = await client.query("SELECT email, name FROM users WHERE id = $1", [req.user.id]);
    const customer = userResult.rows[0];
    await client.query("COMMIT");

    const intro = `Hi ${customer?.name || "traveller"}, your booking was cancelled at your request.`;
    const rows = [
      { label: "Booking reference", value: booking.booking_reference },
      { label: "Route", value: `${booking.from_location} → ${booking.to_location}` },
      { label: "Booking status", value: "Cancelled" },
      { label: "Cancellation reason", value: cancellationReason },
    ];
    const note = "No advance payment was collected, so no refund is due. A ₹200 cancellation fee applies only when a booking is cancelled within 2 hours of booking.";
    const actions = [{ label: "Rebook Now", url: getAppUrl("dashboard") }];
    const text = renderNoticeText({ intro, rows, note, actions });
    if (customer?.email) {
      void sendEmailSafely({
        to: customer.email,
        subject: `GoTrip booking cancelled · ${booking.booking_reference}`,
        text,
        html: renderNoticeEmail({
          label: "Booking update",
          title: "Your booking has been cancelled",
          intro,
          rows,
          note,
          actions,
        }),
      }, "Customer booking cancellation email");
    }
    if (process.env.SUPPORT_EMAIL?.trim()) {
      void sendEmailSafely({
        to: process.env.SUPPORT_EMAIL.trim(),
        subject: `Customer cancellation · ${booking.booking_reference}`,
        text: renderNoticeText({ intro: "A customer has cancelled a GoTrip booking. Please review the details below.", rows }),
        html: renderNoticeEmail({
          label: "GoTrip operations",
          title: "Customer booking cancellation",
          intro: `A customer cancelled booking ${booking.booking_reference}.`,
          rows,
        }),
      }, "Booking cancellation team alert");
    }

    return res.status(200).json({
      success: true,
      message: "Your booking has been cancelled. A confirmation email will be sent if email delivery is configured.",
      booking: (({ pickup_otp_hash, pickup_otp_attempts, ...safeBooking }) => safeBooking)(updatedBooking),
    });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("BOOKING CANCELLATION ROLLBACK ERROR:", rollbackError.message);
      }
    }
    console.error("CUSTOMER BOOKING CANCELLATION ERROR:", error.message);
    return res.status(500).json({ message: "Unable to cancel this booking right now. Please try again." });
  } finally {
    client?.release();
  }
});

// ========================================
// GET USER NOTIFICATIONS
// GET /api/bookings/notifications/:userId
// ========================================

router.get(
  "/notifications/:userId",
  authenticate,
  async (req, res) => {
    try {
      if (!req.user || !req.user.id) {
        return res.status(401).json({
          message: "Unauthorized. Please login again.",
        });
      }

      const { userId } = req.params;

      // Users can only access their own notifications.
      // Admins can access notifications for other users.

      if (
        String(req.user.id) !== String(userId) &&
        req.user.role !== "admin"
      ) {
        return res.status(403).json({
          message: "Access denied.",
        });
      }

      const result = await pool.query(
        `
        SELECT *
        FROM notifications
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 10
        `,
        [userId]
      );

      return res.status(200).json(result.rows);

    } catch (error) {
      console.error("FETCH NOTIFICATIONS ERROR:", error);

      return res.status(500).json({
        message: "Unable to load notifications",
        error:
          process.env.NODE_ENV === "development"
            ? error.message
            : undefined,
      });
    }
  }
);

// ========================================
// MARK NOTIFICATION AS READ
// PATCH /api/bookings/notifications/:id/read
// ========================================

router.patch(
  "/notifications/:id/read",
  authenticate,
  async (req, res) => {
    try {
      if (!req.user || !req.user.id) {
        return res.status(401).json({
          message: "Unauthorized. Please login again.",
        });
      }

      const { id } = req.params;

      const result = await pool.query(
        `
        UPDATE notifications
        SET is_read = TRUE
        WHERE id = $1
          AND (
            user_id = $2
            OR $3 = 'admin'
          )
        RETURNING *
        `,
        [
          id,
          req.user.id,
          req.user.role || "customer",
        ]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          message: "Notification not found or access denied.",
        });
      }

      return res.status(200).json({
        message: "Notification marked as read",
      });

    } catch (error) {
      console.error("MARK NOTIFICATION READ ERROR:", error);

      return res.status(500).json({
        message: "Failed to update notification",
      });
    }
  }
);

export default router;
