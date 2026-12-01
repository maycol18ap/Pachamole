import { randomBytes } from "node:crypto";
import { Algorithm, hash, verify } from "@node-rs/argon2";

export function normalizeAdminUsername(value) {
  if (typeof value !== "string" || value.length > 128) return null;
  const username = value.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,63}$/.test(username) ? username : null;
}

export function isAdminPassword(value) {
  return typeof value === "string" && value.length > 0 && value.isWellFormed() && Buffer.byteLength(value) <= 1024;
}

export function hashAdminPassword(password) {
  return hash(password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19 * 1024,
    timeCost: 2,
    parallelism: 1,
    outputLen: 32,
    salt: randomBytes(16),
  });
}

let dummyHash;

export async function verifyAdminPassword(passwordHash, password) {
  // Give missing accounts the same hashing work as accounts with stored credentials.
  const fallback = await (dummyHash ??= hashAdminPassword(randomBytes(32).toString("base64url")));
  return verify(passwordHash ?? fallback, password);
}
