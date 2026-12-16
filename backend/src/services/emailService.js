import nodemailer from "nodemailer";
import { Resend } from "resend";

function getProvider() {
  const configured = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  return configured || (process.env.RESEND_API_KEY ? "resend" : process.env.SMTP_HOST ? "smtp" : "resend");
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getSupportPhone() {
  return process.env.SUPPORT_PHONE?.trim() || "+91 84658 26241";
}

export function getSupportEmail() {
  return process.env.SUPPORT_CONTACT_EMAIL?.trim() || "support@gotriptravel.in";
}

export function getAppUrl(path = "") {
  const appUrl = (process.env.FRONTEND_URL?.trim() || "https://gotriptravel.in").replace(/\/+$/, "");
  return `${appUrl}/${String(path).replace(/^\/+/, "")}`;
}

const SUPPORT_WHATSAPP_URL = "https://wa.me/918465826241";

export function renderNoticeText({ intro, rows = [], note, actions = [] }) {
  return [
    intro,
    ...rows.map((row) => `${row.label}: ${row.value}`),
    ...(note ? [note] : []),
    ...actions.map((action) => `${action.label}: ${action.url}`),
    "",
    `For more help, write to ${getSupportEmail()} or WhatsApp us at ${SUPPORT_WHATSAPP_URL}.`,
    "GoTrip Support | gotriptravel.in",
  ].join("\n");
}

export function renderNoticeEmail({ label = "GoTrip update", title, intro, rows = [], note, actions = [] }) {
  const rowMarkup = rows.map(({ label: rowLabel, value }) => `
    <tr>
      <td style="width:36%;padding:10px 12px;border-bottom:1px solid #e7eee9;color:#68776d;font-size:13px;vertical-align:top;">${escapeHtml(rowLabel)}</td>
      <td style="width:64%;padding:10px 12px;border-bottom:1px solid #e7eee9;color:#1c3024;font-size:13px;font-weight:700;text-align:right;vertical-align:top;word-break:break-word;">${escapeHtml(value)}</td>
    </tr>`).join("");
  const supportPhone = getSupportPhone();
  const phoneHref = supportPhone.replace(/[^+\d]/g, "");
  const actionMarkup = actions.length ? `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 0;border-collapse:collapse;">
      <tr>${actions.map((action) => `<td style="padding:0 8px 8px 0;"><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#145c43;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">${escapeHtml(action.label)}</a></td>`).join("")}</tr>
    </table>` : "";
  const supportEmail = getSupportEmail();

  return `
    <div style="margin:0;background:#f3f6f4;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#17251f;">
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dfe8e2;border-radius:16px;overflow:hidden;">
        <tr><td style="background:#145c43;padding:22px 30px;color:#ffffff;font-size:21px;font-weight:700;">GoTrip</td></tr>
        <tr><td style="padding:30px;">
          <p style="margin:0 0 9px;color:#23805b;font-size:11px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;">${escapeHtml(label)}</p>
          <h1 style="margin:0 0 12px;color:#17251f;font-size:24px;line-height:1.3;">${escapeHtml(title)}</h1>
          <p style="margin:0 0 20px;color:#52645a;font-size:14px;line-height:1.65;">${escapeHtml(intro)}</p>
          ${rows.length ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border:1px solid #e1eae3;border-radius:10px;border-spacing:0;overflow:hidden;">${rowMarkup}</table>` : ""}
          ${note ? `<p style="margin:20px 0 0;color:#718078;font-size:12px;line-height:1.6;">${escapeHtml(note)}</p>` : ""}
          ${actionMarkup}
        </td></tr>
        <tr><td style="padding:18px 30px;border-top:1px solid #e7eee9;color:#68776d;font-size:12px;line-height:1.7;">
          For more help, write to <a href="mailto:${escapeHtml(supportEmail)}" style="color:#145c43;font-weight:700;text-decoration:none;">${escapeHtml(supportEmail)}</a>, call <a href="tel:${escapeHtml(phoneHref)}" style="color:#145c43;font-weight:700;text-decoration:none;">${escapeHtml(supportPhone)}</a>, or <a href="${SUPPORT_WHATSAPP_URL}" style="color:#145c43;font-weight:700;text-decoration:none;">WhatsApp us</a>.<br>
          <strong style="color:#1c3024;">GoTrip Support</strong> · <a href="https://gotriptravel.in" style="color:#145c43;text-decoration:none;">gotriptravel.in</a>
        </td></tr>
      </table>
    </div>`;
}

export async function sendEmail({ to, subject, text, html, replyTo }) {
  const provider = getProvider();
  const effectiveReplyTo = replyTo || getSupportEmail();

  if (provider === "resend") {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.EMAIL_FROM?.trim();
    if (!apiKey) throw new Error("RESEND_API_KEY is not configured.");
    if (!from) throw new Error("EMAIL_FROM is required when Resend is configured.");

    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.send({
      from,
      to: Array.isArray(to) ? to : [to],
      subject,
      text,
      html,
      replyTo: effectiveReplyTo,
    });
    if (error) throw error;
    return { provider, id: data?.id };
  }

  if (provider !== "smtp") throw new Error("EMAIL_PROVIDER must be either smtp or resend.");

  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const from = (process.env.EMAIL_FROM || process.env.SMTP_FROM)?.trim();
  const user = process.env.SMTP_USER?.trim();
  const configuredPassword = process.env.SMTP_PASS || process.env.SMTP_PASSWORD;
  const pass = host?.toLowerCase() === "smtp.gmail.com"
    ? configuredPassword?.replace(/\s/g, "")
    : configuredPassword;

  if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_HOST, a valid SMTP_PORT, and EMAIL_FROM are required for SMTP delivery.");
  }
  if (Boolean(user) !== Boolean(pass)) {
    throw new Error("Set both SMTP_USER and SMTP_PASS, or leave both unset for an unauthenticated relay.");
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE.toLowerCase() === "true"
      : port === 465,
    ...(user ? { auth: { user, pass } } : {}),
  });
  await transporter.sendMail({ from, to, subject, text, html, replyTo: effectiveReplyTo });
  return { provider };
}

export function sendEmailSafely(email, context) {
  if (!email?.to) return Promise.resolve(false);
  return sendEmail(email)
    .then(() => true)
    .catch((error) => {
      console.error(`${context || "Notification"} email failed:`, {
        message: error.message,
        code: error.code,
        statusCode: error.statusCode,
      });
      return false;
    });
}
