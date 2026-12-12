import { randomBytes } from 'node:crypto';

export type BookingRefGenerator = () => string;

// Base32 alphabet matching /^TC-BK-[A-Z2-7]{6}$/
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function defaultGenerateBookingRef(): string {
  const bytes = randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    const byte = bytes[i] ?? 0;
    suffix += ALPHABET[byte & 31] ?? 'A';
  }
  return `TC-BK-${suffix}`;
}
