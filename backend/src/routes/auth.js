
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool from "../db.js";
import { randomInt, timingSafeEqual } from "crypto";
import { escapeHtml, getSupportEmail, sendEmail } from "../services/emailService.js";

const router = express.Router();

// ========================================
// TEMPORARY OTP STORAGE
// ========================================

const pendingSignups = new Map();
const pendingResets = new Map();
const pendingSignInOtps = new Map();
const signInOtpCooldowns = new Map();

const OTP_EXPIRY = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN = 30 * 1000;
const SIGNIN_OTP_RESEND_COOLDOWN = 30 * 1000;
const RESET_OTP_EXPIRY = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

// ========================================
// GENERATE SECURE OTP
// ========================================

function generateOTP() {
  return randomInt(100000, 1000000).toString();
}

// ========================================
// GENERATE JWT TOKEN
// ========================================

function createToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured.");
  }

  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      mobile: user.mobile,
      role: user.role,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: "7d",
    }
  );
}

// ========================================
// SEND EMAIL OTP
// ========================================

async function sendOTPEmail(email, otp, purpose = "signup") {
  const configuredProvider = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  const provider = configuredProvider ||
    (process.env.RESEND_API_KEY ? "resend" : process.env.SMTP_HOST ? "smtp" : "resend");
  const isReset = purpose === "reset";
  const isSignIn = purpose === "signin";
  const subject = isReset
    ? "Reset your GoTrip password"
    : isSignIn
      ? "Your GoTrip sign-in code"
      : "Verify your email for GoTrip";
  const heading = isReset
    ? "Reset your password"
    : isSignIn
      ? "Sign in to GoTrip"
      : "Verify your email";
  const intro = isReset
    ? "Use this one-time code to reset your GoTrip password."
    : isSignIn
      ? "Use this one-time code to securely sign in to your GoTrip account."
      : "Enter this one-time code to finish creating your GoTrip account.";
  const expiry = isReset ? "10 minutes" : "5 minutes";
  const supportEmail = getSupportEmail();
  const text = isReset
    ? `Hello,\n\nUse this one-time code to reset your GoTrip password: ${otp}\n\nThis code expires in ${expiry}. If you didn't request a password reset, you can ignore this email.\n\nFor help, email ${supportEmail} or WhatsApp us at https://wa.me/918465826241.\nGoTrip Support | gotriptravel.in`
    : isSignIn
      ? `Hello,\n\nUse this one-time code to securely sign in to GoTrip: ${otp}\n\nThis code expires in ${expiry}. If you didn't request this code, you can ignore this email.\n\nFor help, email ${supportEmail} or WhatsApp us at https://wa.me/918465826241.\nGoTrip Support | gotriptravel.in`
      : `Hello,\n\nUse this one-time code to verify your email and finish creating your GoTrip account: ${otp}\n\nThis code expires in ${expiry}. If you didn't create a GoTrip account, you can ignore this email.\n\nFor help, email ${supportEmail} or WhatsApp us at https://wa.me/918465826241.\nGoTrip Support | gotriptravel.in`;
  const html = `
    <div style="margin:0;background:#f3f6f4;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#17251f;">
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dfe8e2;border-radius:16px;overflow:hidden;">
        <tr><td style="background:#145c43;padding:24px 32px;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:.2px;">GoTrip</td></tr>
        <tr><td style="padding:32px;">
          <p style="margin:0 0 10px;color:#23805b;font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;">${isReset ? "Account security" : isSignIn ? "Secure sign in" : "Email verification"}</p>
          <h1 style="margin:0 0 12px;font-size:25px;line-height:1.3;color:#17251f;">${heading}</h1>
          <p style="margin:0 0 24px;color:#52645a;font-size:15px;line-height:1.6;">${intro}</p>
          <div style="padding:20px 16px;background:#f2f7f3;border:1px solid #dce9df;border-radius:12px;text-align:center;">
            <div style="color:#66766c;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">Your one-time code</div>
            <div style="margin-top:10px;color:#145c43;font-family:Arial,Helvetica,sans-serif;font-size:34px;font-weight:700;letter-spacing:9px;">${otp}</div>
          </div>
          <p style="margin:20px 0 0;color:#52645a;font-size:14px;line-height:1.6;">This code expires in <strong>${expiry}</strong>. For your security, never share it with anyone.</p>
          <p style="margin:18px 0 0;color:#718078;font-size:13px;line-height:1.6;">If you didn’t ${isReset ? "request a password reset" : isSignIn ? "request this sign-in code" : "create a GoTrip account"}, you can safely ignore this email.</p>
        </td></tr>
        <tr><td style="padding:18px 32px;border-top:1px solid #e7eee9;color:#68776d;font-size:12px;line-height:1.7;">
          For more help, write to <a href="mailto:${escapeHtml(supportEmail)}" style="color:#145c43;font-weight:700;text-decoration:none;">${escapeHtml(supportEmail)}</a> or <a href="https://wa.me/918465826241" style="color:#145c43;font-weight:700;text-decoration:none;">WhatsApp us</a>.<br>
          <strong style="color:#1c3024;">GoTrip Support</strong> · <a href="https://gotriptravel.in" style="color:#145c43;text-decoration:none;">gotriptravel.in</a>
        </td></tr>
      </table>
    </div>`;

  if (provider === "resend" && !process.env.RESEND_API_KEY) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_API_KEY is not configured.");
    }

    console.log("----------------------------------");
    console.log(`Development OTP for ${email}: ${otp}`);
    console.log("----------------------------------");

    return;
  }

  await sendEmail({ to: email, subject, text, html });
  console.log(`OTP email sent via ${provider} (${purpose}).`);
}

// ========================================
// SIGNUP - STEP 1
// SEND EMAIL OTP
// POST /api/auth/signup-send-otp
// ========================================

async function sendSignupOtp(req, res, role = "customer") {
  try {
    const { name, email, mobile, password, inviteCode } = req.body;

    if (role === "admin") {
      const configuredInvite = Buffer.from(process.env.ADMIN_SIGNUP_INVITE_CODE || "");
      const suppliedInvite = Buffer.from(typeof inviteCode === "string" ? inviteCode : "");
      const matchesInvite = configuredInvite.length > 0 && suppliedInvite.length === configuredInvite.length
        && timingSafeEqual(suppliedInvite, configuredInvite);
      if (inviteCode && !matchesInvite) return res.status(403).json({ success: false, message: "Invalid administrator invite code." });
    }

    if (!name || !email || !mobile || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email, mobile number and password are required.",
      });
    }

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid signup information.",
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanMobile = typeof mobile === "string" ? mobile.trim() : "";

    if (!cleanName || cleanName.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid name.",
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    if (!/^\d{10}$/.test(cleanMobile)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid 10-digit mobile number.",
      });
    }

    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: "Password must contain 6 to 128 characters.",
      });
    }

    // Check existing email/mobile

    const existing = await pool.query(
      `
      SELECT id
      FROM users
      WHERE LOWER(email) = LOWER($1)
         OR ($2::varchar IS NOT NULL AND mobile = $2)
      LIMIT 1
      `,
      [cleanEmail, cleanMobile]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: "An account with this email or mobile already exists.",
      });
    }

    const pendingSignup = pendingSignups.get(cleanEmail);
    if (pendingSignup && Date.now() < pendingSignup.resendAvailableAt) {
      return res.status(429).json({
        success: false,
        message: "Please wait before requesting another code.",
        retryAfterSeconds: Math.ceil((pendingSignup.resendAvailableAt - Date.now()) / 1000),
      });
    }

    // Hash password before temporary storage

    const passwordHash = await bcrypt.hash(password, 12);

    const otp = generateOTP();

    pendingSignups.set(cleanEmail, {
      otp,
      passwordHash,
      name: cleanName,
      email: cleanEmail,
      mobile: cleanMobile,
      role,
      expiresAt: Date.now() + OTP_EXPIRY,
      resendAvailableAt: Date.now() + OTP_RESEND_COOLDOWN,
      attempts: 0,
    });

    try {
      await sendOTPEmail(cleanEmail, otp, "signup");
    } catch (emailError) {
      pendingSignups.delete(cleanEmail);

      console.error("SIGNUP OTP EMAIL ERROR:", {
        message: emailError.message,
        name: emailError.name,
        statusCode: emailError.statusCode,
        code: emailError.code,
      });

      const isSenderRestriction = Number(emailError.statusCode ?? emailError.status) === 403;
      const message = isSenderRestriction
        ? "Resend rejected this email. Verify a domain in Resend and set EMAIL_FROM to an address on that domain. The shared onboarding@resend.dev sender can only deliver to the Resend account owner's email."
        : "Unable to send OTP email. Please try again later.";

      return res.status(502).json({
        success: false,
        message,
        ...(process.env.NODE_ENV === "production"
          ? {}
          : { detail: emailError.message }),
      });
    }

    return res.status(200).json({
      success: true,
      message: "Signup OTP sent successfully.",
      expiresInSeconds: OTP_EXPIRY / 1000,
      resendAfterSeconds: OTP_RESEND_COOLDOWN / 1000,
    });

  } catch (error) {
    console.error("SIGNUP OTP ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Server error while sending signup OTP.",
    });
  }
}

router.post("/signup-send-otp", (req, res) => sendSignupOtp(req, res, "customer"));
router.post("/driver-signup-send-otp", (req, res) => sendSignupOtp(req, res, "driver"));
router.post("/admin-signup-send-otp", (req, res) => sendSignupOtp(req, res, "admin"));

// ========================================
// SIGNUP - STEP 2
// VERIFY OTP AND CREATE ACCOUNT
// POST /api/auth/verify-otp-signup
// ========================================

router.post("/verify-otp-signup", async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (
      typeof email !== "string" ||
      !otp
    ) {
      return res.status(400).json({
        success: false,
        message: "Email and OTP are required.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = String(otp).trim();

    const pendingUser = pendingSignups.get(cleanEmail);

    if (!pendingUser) {
      return res.status(400).json({
        success: false,
        message: "No pending signup found. Please request a new OTP.",
      });
    }

    if (Date.now() > pendingUser.expiresAt) {
      pendingSignups.delete(cleanEmail);

      return res.status(400).json({
        success: false,
        message: "OTP has expired. Please request a new OTP.",
      });
    }

    pendingUser.attempts += 1;

    if (pendingUser.attempts > MAX_OTP_ATTEMPTS) {
      pendingSignups.delete(cleanEmail);

      return res.status(429).json({
        success: false,
        message: "Too many incorrect attempts. Please request a new OTP.",
      });
    }

    if (pendingUser.otp !== cleanOtp) {
      return res.status(400).json({
        success: false,
        message: "Invalid OTP. Please check and try again.",
      });
    }

    // Check again to prevent duplicate account creation

    const existing = await pool.query(
      `
      SELECT id
      FROM users
      WHERE LOWER(email) = LOWER($1)
         OR ($2::varchar IS NOT NULL AND mobile = $2)
      LIMIT 1
      `,
      [pendingUser.email, pendingUser.mobile]
    );

    if (existing.rows.length > 0) {
      pendingSignups.delete(cleanEmail);

      return res.status(409).json({
        success: false,
        message: "An account with this email or mobile already exists.",
      });
    }

    // Create account

    const result = await pool.query(
      `
      INSERT INTO users
      (
        name,
        email,
        mobile,
        password_hash,
        role
      )
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, name, email, mobile, role
      `,
      [
        pendingUser.name,
        pendingUser.email,
        pendingUser.mobile,
        pendingUser.passwordHash,
        pendingUser.role || "customer",
      ]
    );

    const user = result.rows[0];

    // Remove temporary signup data

    pendingSignups.delete(cleanEmail);

    // Generate JWT

    const token = createToken(user);

    return res.status(201).json({
      success: true,
      message: "Account created successfully.",
      token,
      user,
    });

  } catch (error) {
    console.error("SIGNUP VERIFICATION ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Server error during signup verification.",
    });
  }
});

// ========================================
// SIGN IN
// EMAIL OR MOBILE
// POST /api/auth/signin
// ========================================

router.post("/signin", async (req, res) => {
  try {
    const { login, password } = req.body;

    if (
      typeof login !== "string" ||
      typeof password !== "string" ||
      !login.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: "Email/mobile and password are required.",
      });
    }

    const identifier = login.trim();

    const isEmail = identifier.includes("@");

    const query = isEmail
      ? `
        SELECT id, name, email, mobile, password_hash, role
        FROM users
        WHERE LOWER(email) = LOWER($1)
        LIMIT 1
      `
      : `
        SELECT id, name, email, mobile, password_hash, role
        FROM users
        WHERE mobile = $1
        LIMIT 1
      `;

    const result = await pool.query(query, [identifier]);

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Invalid email/mobile or password.",
      });
    }

    const user = result.rows[0];

    const validPassword = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!validPassword) {
      return res.status(401).json({
        success: false,
        message: "Invalid email/mobile or password.",
      });
    }

    // Generate JWT with user ID and role

    const token = createToken(user);

    return res.status(200).json({
      success: true,
      message: "Sign in successful.",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        role: user.role,
      },
    });

  } catch (error) {
    console.error("SIGN-IN ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Server error during sign-in.",
    });
  }
});

// ========================================
// SIGN IN WITH EMAIL OTP - STEP 1
// POST /api/auth/signin-send-otp
// ========================================

router.post("/signin-send-otp", async (req, res) => {
  try {
    const { email } = req.body;

    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid email address.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const now = Date.now();
    const retryAt = signInOtpCooldowns.get(cleanEmail) || 0;

    if (now < retryAt) {
      return res.status(429).json({
        success: false,
        message: "Please wait before requesting another sign-in code.",
        retryAfterSeconds: Math.ceil((retryAt - now) / 1000),
      });
    }

    // Apply the same cooldown for known and unknown addresses to avoid
    // exposing whether an account exists through the request response.
    signInOtpCooldowns.set(cleanEmail, now + SIGNIN_OTP_RESEND_COOLDOWN);
    for (const [address, expiry] of signInOtpCooldowns) {
      if (expiry <= now) signInOtpCooldowns.delete(address);
    }

    const result = await pool.query(
      `SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [cleanEmail]
    );

    const genericResponse = {
      success: true,
      message: "If an account exists for this email, a sign-in code has been sent.",
      expiresInSeconds: OTP_EXPIRY / 1000,
      resendAfterSeconds: SIGNIN_OTP_RESEND_COOLDOWN / 1000,
    };

    if (result.rows.length === 0) {
      return res.status(200).json(genericResponse);
    }

    const otp = generateOTP();
    pendingSignInOtps.set(cleanEmail, {
      otp,
      expiresAt: now + OTP_EXPIRY,
      attempts: 0,
    });

    try {
      await sendOTPEmail(cleanEmail, otp, "signin");
    } catch (emailError) {
      pendingSignInOtps.delete(cleanEmail);
      console.error("SIGN-IN OTP EMAIL ERROR:", {
        message: emailError.message,
        name: emailError.name,
        statusCode: emailError.statusCode,
        code: emailError.code,
      });
      return res.status(502).json({
        success: false,
        message: "Unable to send a sign-in code right now. Please try again later.",
      });
    }

    return res.status(200).json(genericResponse);
  } catch (error) {
    console.error("SIGN-IN OTP ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while requesting a sign-in code.",
    });
  }
});

// ========================================
// SIGN IN WITH EMAIL OTP - STEP 2
// POST /api/auth/signin-verify-otp
// ========================================

router.post("/signin-verify-otp", async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      !/^\d{6}$/.test(String(otp || "").trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter your email and the six-digit code.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const code = String(otp).trim();
    const pending = pendingSignInOtps.get(cleanEmail);

    if (!pending || Date.now() > pending.expiresAt) {
      pendingSignInOtps.delete(cleanEmail);
      return res.status(401).json({
        success: false,
        message: "That code is invalid or expired. Request a new sign-in code.",
      });
    }

    pending.attempts += 1;
    if (pending.attempts > MAX_OTP_ATTEMPTS) {
      pendingSignInOtps.delete(cleanEmail);
      return res.status(429).json({
        success: false,
        message: "Too many incorrect attempts. Request a new sign-in code.",
      });
    }

    if (pending.otp !== code) {
      return res.status(401).json({
        success: false,
        message: "That code is invalid or expired. Check it and try again.",
      });
    }

    const result = await pool.query(
      `SELECT id, name, email, mobile, role FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [cleanEmail]
    );
    const user = result.rows[0];
    pendingSignInOtps.delete(cleanEmail);
    signInOtpCooldowns.delete(cleanEmail);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "That code is invalid or expired. Request a new sign-in code.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Sign in successful.",
      token: createToken(user),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("SIGN-IN OTP VERIFICATION ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while verifying the sign-in code.",
    });
  }
});

// ========================================
// FORGOT PASSWORD - STEP 1
// SEND RESET OTP
// POST /api/auth/forgot-password
// ========================================

router.post("/forgot-password", async (req, res) => {
  try {
    const { email } = req.body;

    if (
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid email address is required.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    const userResult = await pool.query(
      `
      SELECT id, email
      FROM users
      WHERE LOWER(email) = LOWER($1)
      LIMIT 1
      `,
      [cleanEmail]
    );

    // Generic response prevents account enumeration

    const genericResponse = {
      success: true,
      message: "If the account exists, a password reset code will be sent.",
    };

    if (userResult.rows.length === 0) {
      return res.status(200).json(genericResponse);
    }

    const code = generateOTP();

    pendingResets.set(cleanEmail, {
      code,
      expiresAt: Date.now() + RESET_OTP_EXPIRY,
      attempts: 0,
    });

    try {
      await sendOTPEmail(cleanEmail, code, "reset");
    } catch (emailError) {
      pendingResets.delete(cleanEmail);

      console.error("RESET OTP EMAIL ERROR:", emailError.message);

      return res.status(502).json({
        success: false,
        message: "Unable to send password reset email. Please try again later.",
      });
    }

    return res.status(200).json(genericResponse);

  } catch (error) {
    console.error("FORGOT PASSWORD ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Server error while processing request.",
    });
  }
});

// ========================================
// FORGOT PASSWORD - STEP 2
// VERIFY OTP AND UPDATE PASSWORD
// POST /api/auth/reset-password
// ========================================

router.post("/reset-password", async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;

    if (
      typeof email !== "string" ||
      !code ||
      typeof newPassword !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Email, reset code, and new password are required.",
      });
    }

    if (
      newPassword.length < 6 ||
      newPassword.length > 128
    ) {
      return res.status(400).json({
        success: false,
        message: "New password must contain 6 to 128 characters.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = String(code).trim();

    const resetRecord = pendingResets.get(cleanEmail);

    if (!resetRecord) {
      return res.status(400).json({
        success: false,
        message: "No active password reset request found. Please request a new code.",
      });
    }

    if (Date.now() > resetRecord.expiresAt) {
      pendingResets.delete(cleanEmail);

      return res.status(400).json({
        success: false,
        message: "Reset code has expired. Please request a new one.",
      });
    }

    resetRecord.attempts += 1;

    if (resetRecord.attempts > MAX_OTP_ATTEMPTS) {
      pendingResets.delete(cleanEmail);

      return res.status(429).json({
        success: false,
        message: "Too many incorrect attempts. Please request a new code.",
      });
    }

    if (resetRecord.code !== cleanCode) {
      return res.status(400).json({
        success: false,
        message: "Invalid reset code. Please check and try again.",
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    const updateResult = await pool.query(
      `
      UPDATE users
      SET password_hash = $1
      WHERE LOWER(email) = LOWER($2)
      RETURNING id
      `,
      [passwordHash, cleanEmail]
    );

    if (updateResult.rows.length === 0) {
      pendingResets.delete(cleanEmail);

      return res.status(404).json({
        success: false,
        message: "Account not found.",
      });
    }

    pendingResets.delete(cleanEmail);

    return res.status(200).json({
      success: true,
      message: "Password reset successfully. You can now sign in with your new password.",
    });

  } catch (error) {
    console.error("RESET PASSWORD ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Server error during password reset.",
    });
  }
});

export default router;
