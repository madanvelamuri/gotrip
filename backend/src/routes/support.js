import express from "express";
import pool from "../db.js";
import { renderNoticeEmail, renderNoticeText, sendEmailSafely } from "../services/emailService.js";

const router = express.Router();

function getContactEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function getCustomerMessage(value) {
  return String(value || "")
    .replace(/^Email:\s*[^\r\n]+\s*/i, "")
    .replace(/^Query Details:\s*/i, "")
    .trim();
}

function notifySupport({ subject, title, intro, rows, replyTo }) {
  const supportEmail = getContactEmail(process.env.SUPPORT_EMAIL);
  if (!supportEmail) return;
  const text = renderNoticeText({ intro, rows });
  void sendEmailSafely({
    to: supportEmail,
    replyTo: replyTo || undefined,
    subject,
    text,
    html: renderNoticeEmail({ label: "GoTrip team inbox", title, intro, rows }),
  }, "Support team notification");
}

function notifyCustomer({ to, subject, title, intro, rows }) {
  if (!to) return;
  const text = renderNoticeText({ intro, rows });
  void sendEmailSafely({
    to,
    subject,
    text,
    html: renderNoticeEmail({ label: "GoTrip support", title, intro, rows }),
  }, "Customer support notification");
}

/*
========================================
SUBMIT FEEDBACK
========================================
*/
router.post("/feedback", async (req, res) => {
  try {
    const { userId, rating, comments } = req.body;

    if (!Number.isInteger(Number(rating)) || Number(rating) < 1 || Number(rating) > 5) {
      return res.status(400).json({ message: "Rating must be between 1 and 5." });
    }
    if (!String(comments || "").trim()) {
      return res.status(400).json({ message: "Please add a comment before submitting feedback." });
    }

    const insertResult = await pool.query(
      `INSERT INTO customer_feedback
       (user_id, rating, comments)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [userId || null, Number(rating), String(comments).trim()]
    );

    let customerEmail = getContactEmail(req.body.contactEmail || req.body.email);
    if (!customerEmail && userId) {
      try {
        const userResult = await pool.query("SELECT email FROM users WHERE id = $1", [userId]);
        customerEmail = getContactEmail(userResult.rows[0]?.email);
      } catch (error) {
        console.error("Feedback receipt address lookup failed:", error.message);
      }
    }
    const feedbackId = insertResult.rows[0]?.id;
    notifyCustomer({
      to: customerEmail,
      subject: "GoTrip has received your feedback",
      title: "Thank you for your feedback",
      intro: "We appreciate you taking the time to share your experience. Your feedback has been received and will help us improve our service.",
      rows: [{ label: "Feedback reference", value: feedbackId ? `FB-${feedbackId}` : "Received" }, { label: "Rating", value: `${Number(rating)} / 5` }],
    });
    notifySupport({
      subject: `New GoTrip feedback${feedbackId ? ` FB-${feedbackId}` : ""}`,
      title: "New customer feedback",
      intro: String(comments).trim(),
      rows: [{ label: "Rating", value: `${Number(rating)} / 5` }, { label: "Customer", value: customerEmail || (userId ? `User ${userId}` : "Guest") }],
      replyTo: customerEmail,
    });

    return res.json({
      message: "Thank you for your valuable feedback!",
    });

  } catch (error) {
    console.error("Feedback submission error:", error);

    return res.status(500).json({
      message: "Failed to submit feedback.",
    });
  }
});

/*
========================================
SUBMIT SUPPORT TICKET
========================================
*/
router.post("/ticket", async (req, res) => {
  try {
    // Accept both existing and frontend field names.
    const userId = req.body.userId || null;

    const subject =
      req.body.subject ||
      req.body.category ||
      req.body.subjectCategory ||
      "General Query";

    const message =
      req.body.message ||
      req.body.description ||
      req.body.queryDescription;
    const bookingReference = String(req.body.bookingReference || "").trim().slice(0, 50);
    let contactEmail = getContactEmail(req.body.contactEmail || req.body.email);

    // Validate required fields.
    if (!message || !String(message).trim()) {
      return res.status(400).json({
        success: false,
        message: "Query description is required.",
      });
    }

    // Insert support ticket.
    const insertResult = await pool.query(
      `INSERT INTO support_tickets
       (user_id, subject, message, status, booking_reference)
       VALUES ($1, $2, $3, 'open', $4)
       RETURNING id`,
      [userId, subject, getCustomerMessage(message), bookingReference || null]
    );

    if (!contactEmail && userId) {
      try {
        const userResult = await pool.query("SELECT email FROM users WHERE id = $1", [userId]);
        contactEmail = getContactEmail(userResult.rows[0]?.email);
      } catch (error) {
        console.error("Support receipt address lookup failed:", error.message);
      }
    }
    const ticketId = insertResult.rows[0]?.id;
    const reference = ticketId ? `TK-${ticketId}` : "Support request";
    notifyCustomer({
      to: contactEmail,
      subject: `GoTrip Support: We received your request (${reference})`,
      title: "Your support request has been received",
      intro: "Thank you for contacting GoTrip Support. Our team will reply within 2 hours using this email address.",
      rows: [
        { label: "Ticket reference", value: reference },
        { label: "Booking ID", value: bookingReference || "Not provided" },
        { label: "Topic", value: subject },
        { label: "Your message", value: getCustomerMessage(message) },
        { label: "Status", value: "Open — awaiting review" },
      ],
    });
    notifySupport({
      subject: `New GoTrip support ticket ${reference}`,
      title: `New support ticket ${reference}`,
      intro: String(message).trim(),
      rows: [
        { label: "Ticket reference", value: reference },
        { label: "Booking ID", value: bookingReference || "Not provided" },
        { label: "Topic", value: subject },
        { label: "Customer", value: contactEmail || (userId ? `User ${userId}` : "Guest") },
        { label: "Customer message", value: getCustomerMessage(message) },
      ],
      replyTo: contactEmail,
    });

    return res.status(201).json({
      success: true,
      message:
        "Support ticket submitted successfully. Our team will contact you shortly.",
    });

  } catch (error) {
    console.error("Support ticket error:", {
      message: error.message,
      code: error.code,
      detail: error.detail,
      table: error.table,
      column: error.column,
    });

    return res.status(500).json({
      success: false,
      message: "Failed to submit support ticket.",
    });
  }
});

export default router;
