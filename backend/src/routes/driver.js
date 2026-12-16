import express from "express";
import pool from "../db.js";
import { authenticate, authorizeDriver } from "../middleware/auth.js";

const router = express.Router();
const driverAccess = [authenticate, authorizeDriver];

router.get("/dashboard", ...driverAccess, async (req, res) => {
  try {
    const [driverResult, ridesResult, earningsResult] = await Promise.all([
      pool.query("SELECT driver_online FROM public.users WHERE id = $1 AND role = 'driver'", [req.user.id]),
      pool.query(`
        SELECT id, booking_reference, from_location, to_location, travel_date, travel_time,
          vehicle_type, distance_km, fare_distance_km, total_fare, status, driver_status
        FROM public.bookings
        WHERE assigned_driver_id = $1
          AND driver_status IN ('offered', 'accepted', 'started')
        ORDER BY CASE driver_status WHEN 'started' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END,
          travel_date ASC, travel_time ASC
      `, [req.user.id]),
      pool.query(`
        SELECT COALESCE(SUM(total_fare), 0)::numeric AS earnings,
          COUNT(*)::int AS trips
        FROM public.bookings
        WHERE assigned_driver_id = $1
          AND driver_status = 'completed'
          AND driver_completed_at IS NOT NULL
          AND (driver_completed_at AT TIME ZONE 'Asia/Kolkata')::date =
            (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
      `, [req.user.id]),
    ]);
    if (!driverResult.rows.length) return res.status(403).json({ message: "Driver account not found." });
    return res.json({
      online: Boolean(driverResult.rows[0].driver_online),
      rides: ridesResult.rows,
      today: {
        earnings: Number(earningsResult.rows[0]?.earnings || 0),
        trips: Number(earningsResult.rows[0]?.trips || 0),
        rating: null,
      },
    });
  } catch (error) {
    console.error("DRIVER DASHBOARD ERROR:", error.message);
    return res.status(500).json({ message: "Unable to load the driver dashboard." });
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

router.patch("/bookings/:id/start", ...driverAccess, async (req, res) => {
  try {
    const result = await pool.query(`
      UPDATE public.bookings
      SET driver_status = 'started'
      WHERE id = $1 AND assigned_driver_id = $2
        AND driver_status = 'accepted' AND status = 'confirmed'
      RETURNING id, booking_reference, driver_status
    `, [req.params.id, req.user.id]);
    if (!result.rows.length) return res.status(409).json({ message: "Accept this confirmed ride before starting it." });
    return res.json({ success: true, booking: result.rows[0] });
  } catch (error) {
    console.error("DRIVER TRIP START ERROR:", error.message);
    return res.status(500).json({ message: "Unable to start this trip." });
  }
});

router.patch("/bookings/:id/end", ...driverAccess, async (req, res) => {
  try {
    const result = await pool.query(`
      UPDATE public.bookings
      SET driver_status = 'completed',
          driver_completed_at = CURRENT_TIMESTAMP,
          status = 'completed'
      WHERE id = $1 AND assigned_driver_id = $2 AND driver_status = 'started'
      RETURNING id, booking_reference, total_fare, driver_status, driver_completed_at
    `, [req.params.id, req.user.id]);
    if (!result.rows.length) return res.status(409).json({ message: "Start this trip before ending it." });
    return res.json({ success: true, booking: result.rows[0], fare: Number(result.rows[0].total_fare || 0) });
  } catch (error) {
    console.error("DRIVER TRIP END ERROR:", error.message);
    return res.status(500).json({ message: "Unable to complete this trip." });
  }
});

export default router;
