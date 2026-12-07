// Configuration read from the environment (loaded by node --env-file=.env).

export const PORT = Number(process.env.PORT) || 3000;
export const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
export const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/readinglist';

export const JWT_SECRET = process.env.JWT_SECRET;

// jsonwebtoken reads a plain number as seconds but a numeric *string* as milliseconds,
// so "3600" from the environment is turned into the number 3600 (one hour).
const rawExpiresIn = process.env.JWT_EXPIRES_IN || '1h';
export const JWT_EXPIRES_IN = /^\d+$/.test(rawExpiresIn) ? Number(rawExpiresIn) : rawExpiresIn;

export const MIN_SECRET_LENGTH = 32;

// Called before anything else at start-up: without a strong secret every token
// could be forged, so the server refuses to start.
export function checkSecretOrExit() {
  if (!JWT_SECRET || JWT_SECRET.length < MIN_SECRET_LENGTH) {
    console.error(
      `JWT_SECRET is ${JWT_SECRET ? `only ${JWT_SECRET.length} characters long` : 'missing'}: ` +
        `set a random secret of at least ${MIN_SECRET_LENGTH} characters in server/.env (see .env.example).`,
    );
    process.exit(1);
  }
}
