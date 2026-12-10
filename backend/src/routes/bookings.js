
import express from "express";
import pool from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { calculateFare } from "../utils/fare.js";
import { renderNoticeEmail, sendEmailSafely } from "../services/emailService.js";
import { processExpiredBookings } from "../services/bookingLifecycleService.js";
import { splitTravelSchedule } from "../services/travelSchedule.js";

const router = express.Router();

// ========================================
// CREATE BOOKING
// POST /api/bookings
// ========================================

router.post("/", authenticate, async (req, res) => {
  try {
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
      travelDate,
    } = req.body;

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

    if (!["local", "outstation"].includes(normalizedTripType)) {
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

    const fare = calculateFare(
      numericDistance,
      rate
    );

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
        $15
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
        vehicleType,
        rate,
        fare,
        schedule?.date || null,
        schedule?.time || null,
        "pending",
      ]
    );

    const booking = result.rows[0];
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
      { label: "Vehicle", value: vehicleType },
      { label: "Estimated fare", value: `₹${fare.toLocaleString("en-IN")}` },
    ];
    const intro = `Hi ${customer?.name || "traveller"}, your GoTrip booking request has been received.`;
    const text = [intro, ...rows.map((row) => `${row.label}: ${row.value}`)].join("\n");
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
        ratePerKm: rate,
        distanceKm: numericDistance,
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

    return res.status(200).json(result.rows);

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
      `UPDATE bookings SET status = 'cancelled' WHERE id = $1 RETURNING *`,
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
    const text = [intro, ...rows.map((row) => `${row.label}: ${row.value}`)].join("\n");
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
          note: "Under GoTrip’s current booking policy, customer-cancelled trips are not eligible for an advance refund. Contact support if you need help.",
        }),
      }, "Customer booking cancellation email");
    }
    if (process.env.SUPPORT_EMAIL?.trim()) {
      void sendEmailSafely({
        to: process.env.SUPPORT_EMAIL.trim(),
        subject: `Customer cancelled booking · ${booking.booking_reference}`,
        text: `A customer cancelled a booking.\n\n${rows.map((row) => `${row.label}: ${row.value}`).join("\n")}`,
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
      booking: updatedBooking,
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
