import pool from "../db.js";
import { getAppUrl, renderNoticeEmail, renderNoticeText, sendEmailSafely } from "./emailService.js";

let lifecycleRun;

/** Cancels unconfirmed pickups after their scheduled time and completes confirmed trips after their travel date. */
export function processExpiredBookings() {
  if (lifecycleRun) return lifecycleRun;
  lifecycleRun = processExpiredBookingsOnce().finally(() => { lifecycleRun = null; });
  return lifecycleRun;
}

async function processExpiredBookingsOnce() {
  const client = await pool.connect();
  let changed = [];
  let paymentTrackingAvailable = true;
  try {
    await client.query("BEGIN");
    const pickupTimeColumn = await client.query(`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'bookings'
          AND column_name = 'travel_time'
      ) AS available
    `);
    // Older production databases may not have received the travel_time
    // migration yet. Keep lifecycle processing alive and treat those pickups
    // as end-of-day until the column is present.
    const pickupDeadline = pickupTimeColumn.rows[0]?.available
      ? "(b.travel_date + COALESCE(b.travel_time, TIME '23:59:59'))"
      : "(b.travel_date + TIME '23:59:59')";
    const paymentTableCheck = await client.query(`
      SELECT to_regclass('public.payment_verifications') IS NOT NULL AS available
    `);
    paymentTrackingAvailable = Boolean(paymentTableCheck.rows[0]?.available);
    const paymentJoin = paymentTrackingAvailable
      ? `LEFT JOIN LATERAL (
          SELECT id, amount, status, transaction_ref
          FROM public.payment_verifications
          WHERE booking_id = t.id
          ORDER BY created_at DESC, id DESC
          LIMIT 1
        ) pv ON TRUE`
      : `LEFT JOIN LATERAL (
          SELECT NULL::integer AS id, NULL::numeric AS amount,
            NULL::text AS status, NULL::text AS transaction_ref
        ) pv ON TRUE`;
    if (!paymentTrackingAvailable) {
      console.error("Payment tracking table public.payment_verifications is missing; lifecycle updates will continue without automatic refund tracking.");
    }
    const result = await client.query(`
      WITH transitioned AS (
        UPDATE bookings b
        SET status = CASE WHEN b.status = 'pending' THEN 'cancelled' ELSE 'completed' END
        WHERE b.travel_date IS NOT NULL
          AND b.status IN ('pending', 'confirmed')
          AND (
            (b.status = 'pending' AND
              ${pickupDeadline} <
              (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata'))
            OR
            (b.status = 'confirmed' AND
              b.travel_date < ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date))
          )
        RETURNING b.*
      )
      SELECT t.*, u.name AS customer_name, u.email,
        pv.id AS payment_id, pv.amount AS payment_amount,
        pv.status AS payment_status, pv.transaction_ref
      FROM transitioned t
      LEFT JOIN public.users u ON u.id = t.user_id
      ${paymentJoin}
    `);
    changed = result.rows;

    let refundTrackingColumnsAvailable = paymentTrackingAvailable;
    for (const booking of changed) {
      const wasPending = booking.status === "cancelled";
      let refundQueued = wasPending && booking.payment_id && ["pending", "verified"].includes(booking.payment_status);
      if (refundQueued) {
        if (!refundTrackingColumnsAvailable) {
          refundQueued = false;
        } else {
          await client.query("SAVEPOINT refund_tracking");
          try {
            await client.query(`
              UPDATE public.payment_verifications
              SET refund_status = 'pending',
                  refund_amount = amount,
                  refund_requested_at = COALESCE(refund_requested_at, CURRENT_TIMESTAMP)
              WHERE id = $1 AND refund_status <> 'processed'
            `, [booking.payment_id]);
            await client.query("RELEASE SAVEPOINT refund_tracking");
          } catch (error) {
            await client.query("ROLLBACK TO SAVEPOINT refund_tracking");
            await client.query("RELEASE SAVEPOINT refund_tracking");
            if (error.code === "42703" && /refund_status|refund_amount|refund_requested_at/i.test(error.message || "")) {
              refundTrackingColumnsAvailable = false;
              refundQueued = false;
              console.error("Refund tracking migration is missing; booking status was updated without queuing its refund.");
            } else {
              throw error;
            }
          }
        }
      }
      const message = wasPending
        ? `GoTrip cancelled booking ${booking.booking_reference} because its pickup time passed without confirmation.${refundQueued ? ` A full refund of ₹${Number(booking.payment_amount).toLocaleString("en-IN")} is queued for processing.` : !paymentTrackingAvailable ? " We could not check payment records for this booking. If a payment was deducted, please contact GoTrip Support so we can review it." : " If a payment was deducted, please contact GoTrip support so we can check it."}`
        : `Your trip ${booking.booking_reference} is marked completed. Thank you for travelling with GoTrip.`;
      await client.query(`
        INSERT INTO notifications (user_id, title, message, is_read, created_at)
        VALUES ($1, $2, $3, FALSE, CURRENT_TIMESTAMP)
      `, [booking.user_id, wasPending ? "Booking cancelled by GoTrip" : "Trip completed", message]);
      booking.refund_queued = Boolean(refundQueued);
    }
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    throw error;
  } finally {
    client.release();
  }

  for (const booking of changed) {
    const wasPending = booking.status === "cancelled";
    const rows = [
      { label: "Booking reference", value: booking.booking_reference },
      { label: "Route", value: `${booking.from_location} → ${booking.to_location}` },
      { label: "Pickup", value: `${booking.travel_date}${booking.travel_time ? ` · ${String(booking.travel_time).slice(0, 5)}` : ""} (India time)` },
      { label: "Status", value: wasPending ? "Cancelled by GoTrip" : "Completed" },
      ...(booking.refund_queued ? [{ label: "Full refund", value: `₹${Number(booking.payment_amount).toLocaleString("en-IN")} · pending UPI transfer` }] : []),
    ];
    const intro = wasPending
      ? `Hi ${booking.customer_name || "traveller"}, we’re sorry, but we couldn’t confirm your GoTrip booking before its scheduled pickup time, so we cancelled it automatically.`
      : `Hi ${booking.customer_name || "traveller"}, your scheduled travel date has passed and your GoTrip trip is now marked completed. Thank you for travelling with us.`;
    const note = wasPending
      ? (booking.refund_queued
          ? "We’ve queued a full refund of your submitted advance to the original UPI payment. Our billing team must complete the UPI transfer; we’ll email you when it has been processed. We’re sorry for the inconvenience and appreciate your understanding."
          : !paymentTrackingAvailable
            ? "We could not check the payment records for this booking. If any payment was deducted, please contact GoTrip Support so we can review it promptly. We’re sorry for the inconvenience."
          : Number(booking.payment_amount || 0) > 0
            ? "A payment is recorded for this booking, but we could not queue its refund automatically. Please contact GoTrip Support so we can review it promptly. We’re sorry for the inconvenience."
            : "No payment was collected for this booking, so no refund is due. If you believe a payment was taken, please contact GoTrip Support and we’ll check it promptly.")
      : "We hope you had a pleasant journey. Thank you for choosing GoTrip.";
    const actions = wasPending
      ? [{ label: "Rebook Now", url: getAppUrl("dashboard") }]
      : [
          { label: "Rate Your Trip", url: getAppUrl("dashboard?feedback=1") },
          { label: "Book Again", url: getAppUrl("dashboard") },
        ];
    const text = renderNoticeText({ intro, rows, note, actions });
    if (booking.email) {
      void sendEmailSafely({
        to: booking.email,
        subject: wasPending ? `GoTrip booking cancelled · ${booking.booking_reference}` : `GoTrip trip completed · ${booking.booking_reference}`,
        text,
        html: renderNoticeEmail({ label: "Booking update", title: wasPending ? "We’re sorry — your booking was cancelled" : "Your GoTrip trip is complete", intro, rows, note, actions }),
      }, "Automatic booking lifecycle email");
    }
    if (booking.refund_queued && process.env.SUPPORT_EMAIL?.trim()) {
      const refundOpsRows = [
        ...rows,
        { label: "Customer", value: `${booking.customer_name || "Customer"} (${booking.email || "no email"})` },
        { label: "UPI transaction reference", value: booking.transaction_ref || "Not provided" },
      ];
      const refundOpsIntro = `A pending booking has passed its pickup time and was cancelled automatically. Please transfer the full submitted advance and then mark the refund as processed in Admin.`;
      void sendEmailSafely({
        to: process.env.SUPPORT_EMAIL.trim(),
        subject: `Action required: Refund for ${booking.booking_reference}`,
        text: renderNoticeText({ intro: refundOpsIntro, rows: refundOpsRows }),
        html: renderNoticeEmail({ label: "GoTrip billing action", title: "Refund transfer requires processing", intro: refundOpsIntro, rows: refundOpsRows }),
      }, "Automatic refund alert");
    }
  }
  return changed.length;
}
