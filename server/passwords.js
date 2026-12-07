import bcrypt from 'bcrypt';

// Cost factor 12: 2^12 rounds of bcrypt's key setup per hash (see README for timings).
export const BCRYPT_COST = 12;
export const MIN_PASSWORD_LENGTH = 8;
// bcrypt only uses the first 72 *bytes* of its input; anything after that is ignored.
// A longer password would silently be "the same" as its first 72 bytes, so it is refused.
export const MAX_PASSWORD_BYTES = 72;

// Returns an error message, or null when the password is acceptable.
export function passwordProblem(password) {
  if (typeof password !== 'string') return 'password must be a string';
  if (password.length < MIN_PASSWORD_LENGTH) return `password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  // Bytes, not characters: "ş" or an emoji takes 2 to 4 bytes in UTF-8.
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    return `password must be at most ${MAX_PASSWORD_BYTES} bytes (UTF-8)`;
  }
  return null;
}

export function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_COST); // returns a promise: always await it
}

export function checkPassword(password, hash) {
  return bcrypt.compare(password, hash);
}
