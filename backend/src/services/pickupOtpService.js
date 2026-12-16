import { createHmac, randomInt } from "node:crypto";

export function createPickupOtp() {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required to create a pickup OTP.");
  const code = String(randomInt(100000, 1000000));
  return { code, hash: hashPickupOtp(code) };
}

export function hashPickupOtp(code) {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required to verify a pickup OTP.");
  return createHmac("sha256", process.env.JWT_SECRET).update(String(code)).digest("hex");
}
