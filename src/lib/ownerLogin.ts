import { ownerKey, secretMatches } from "./api";

// Owners type local numbers (010-362 5688) while OWNER_PHONE is stored international (6010...).
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("0") ? `60${digits.slice(1)}` : digits;
}

// The phone only identifies the owner (a stall's number is public); the key is the secret.
export function ownerLoginMatches(phone: string, key: string): boolean {
  const expected = normalizePhone(process.env.OWNER_PHONE ?? "");
  const phoneOk = secretMatches(normalizePhone(phone), expected);
  const keyOk = secretMatches(key, ownerKey());
  return phoneOk && keyOk;
}
