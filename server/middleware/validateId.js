import mongoose from 'mongoose';

// Used on every route with an :id. A malformed id is the client's mistake (400) and never
// reaches the database; a well-formed id that matches nothing is answered later with 404.
// isObjectIdOrHexString accepts only an ObjectId or a 24-character hex string.
export function validateId(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ error: `"${req.params.id}" is not a valid id` });
  }
  next();
}
