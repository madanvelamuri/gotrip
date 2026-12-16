import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

function getEncryptionKey() {
  const configured = process.env.DRIVER_DOC_ENCRYPTION_KEY?.trim();
  if (!configured || !/^[a-f\d]{64}$/i.test(configured)) {
    const error = new Error("Driver document encryption is not configured. Set DRIVER_DOC_ENCRYPTION_KEY to a private 64-character hex key.");
    error.statusCode = 503;
    throw error;
  }
  return Buffer.from(configured, "hex");
}

export function encryptDriverDocument(content) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encryptedContent = Buffer.concat([cipher.update(content), cipher.final()]);
  return { encryptedContent, encryptionIv: iv, encryptionTag: cipher.getAuthTag() };
}

export function decryptDriverDocument(document) {
  const decipher = createDecipheriv("aes-256-gcm", getEncryptionKey(), document.encryption_iv);
  decipher.setAuthTag(document.encryption_tag);
  return Buffer.concat([decipher.update(document.encrypted_content), decipher.final()]);
}
