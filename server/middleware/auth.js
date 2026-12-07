import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { JWT_EXPIRES_IN, JWT_SECRET } from '../config.js';

const ALGORITHM = 'HS256';

// The token says who the user is (sub) and their role, and nothing else:
// no email, no hash. It always expires.
export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, {
    algorithm: ALGORITHM,
    expiresIn: JWT_EXPIRES_IN,
  });
}

// Every 401 looks the same: a generic message and the WWW-Authenticate header that
// tells the client which authentication scheme the API expects.
export function sendUnauthorized(res, message = 'Authentication required: missing, invalid or expired token') {
  return res.set('WWW-Authenticate', 'Bearer').status(401).json({ error: message });
}

// Authentication: who is calling? Reads "Authorization: Bearer <token>", verifies the
// token, loads the user and puts it on req.user. Every failure that is the client's
// fault is a 401; any other error (for example the database is down) goes to next(err).
export async function requireAuth(req, res, next) {
  const header = req.get('Authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) return sendUnauthorized(res);

  let payload;
  try {
    // algorithms is pinned: a token signed with any other algorithm (or "none") is refused.
    payload = jwt.verify(match[1], JWT_SECRET, { algorithms: [ALGORITHM] });
  } catch (err) {
    // JsonWebTokenError covers a bad signature or a malformed token; TokenExpiredError and
    // NotBeforeError are subclasses of it. Anything else is unexpected: a server error.
    if (err instanceof jwt.JsonWebTokenError) return sendUnauthorized(res);
    return next(err);
  }

  if (typeof payload.sub !== 'string' || !mongoose.isObjectIdOrHexString(payload.sub)) {
    return sendUnauthorized(res);
  }

  let user;
  try {
    user = await User.findById(payload.sub);
  } catch (err) {
    return next(err); // a database problem is not the client's fault: 500, not 401
  }
  // A valid token for an account that was deleted since: not authenticated any more.
  if (!user) return sendUnauthorized(res);

  req.user = user;
  next();
}

// Authorization: may this (authenticated) user do this? Returns a middleware that must
// run after requireAuth. The role comes from the database (req.user), so a role change
// takes effect immediately, not only when a new token is issued.
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return sendUnauthorized(res);
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: `Only ${roles.join(' or ')} accounts may do this` });
    }
    next();
  };
}
