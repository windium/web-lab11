import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import Author from './models/Author.js';
import Book, { GENRES } from './models/Book.js';
import { CLIENT_ORIGIN, MONGODB_URI, PORT, checkSecretOrExit } from './config.js';
import { requestLogger } from './middleware/logger.js';
import { validateId } from './middleware/validateId.js';
import User from './models/User.js';
import { checkPassword, hashPassword, passwordProblem } from './passwords.js';
import { requireAuth, requireRole, sendUnauthorized, signToken } from './middleware/auth.js';

const app = express();

// 1. Logger first, so every request is logged, including the ones rejected later.
app.use(requestLogger);

// Only the client's exact origin may call the API from a browser.
// exposedHeaders lets the client's JavaScript read these two response headers.
app.use(cors({ origin: CLIENT_ORIGIN, exposedHeaders: ['X-Total-Count', 'Location'] }));

// Must come before the routes, otherwise req.body is undefined.
app.use(express.json());

app.get('/api/health', async (req, res) => {
  res.json({ status: 'ok' });
});

// ---------------------------------------------------------------------------
// Helpers shared by the routes
// ---------------------------------------------------------------------------

const AUTHOR_FIELDS = ['name', 'born'];

// Copies only the listed fields that are present in the body. Everything else
// (id, _id, createdAt, unknown fields) is ignored.
function pick(body, fields) {
  const source = body !== null && typeof body === 'object' ? body : {};
  return Object.fromEntries(fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]));
}

// A malformed id is a 400; a well-formed id that matches nothing is a 404 (checked later).
// isObjectIdOrHexString accepts only a 24-character hex string (or an ObjectId).
function isValidId(id) {
  return mongoose.isObjectIdOrHexString(id);
}

// The one place where database errors become HTTP answers. Every route that talks to
// MongoDB sends its errors here. Errors that are not the client's fault go on to the
// error middleware as real server errors (500).
function handleDbError(err, res, next) {
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) =>
      e instanceof mongoose.Error.CastError ? `${e.path} has an invalid value (${JSON.stringify(e.value)})` : e.message,
    );
    return res.status(400).json({ error: 'Validation failed', details });
  }
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: `${err.path} has an invalid value (${JSON.stringify(err.value)})` });
  }
  if (err.code === 11000) {
    const fields = Object.keys(err.keyPattern ?? {});
    const message = fields.includes('email')
      ? 'An account with this email already exists'
      : fields.includes('title')
        ? 'You already have a book with this title by this author'
        : fields.includes('name')
          ? 'An author with this name already exists'
          : 'This would create a duplicate';
    return res.status(409).json({ error: message });
  }
  return next(err);
}

// ---------------------------------------------------------------------------
// Authentication (public routes: registered before any requireAuth line)
// ---------------------------------------------------------------------------

// Anyone may create an account. Only email and password are read from the body:
// a "role" (or any other field) is ignored, so registration always creates a user.
app.post('/api/auth/register', async (req, res, next) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'email and password are required and must be strings' });
  }
  const problem = passwordProblem(password);
  if (problem) return res.status(400).json({ error: problem });

  try {
    const passwordHash = await hashPassword(password); // bcrypt, cost 12; the password itself is never stored
    // No "find then insert": the unique index on email answers a duplicate with 11000 -> 409.
    const user = await User.create({ email, passwordHash });
    res.status(201).location('/api/me').json(user); // toJSON removes passwordHash
  } catch (err) {
    handleDbError(err, res, next);
  }
});

// A real bcrypt hash (same cost) of a random value nobody knows. When the email is unknown
// the password is compared against it, so an unknown email takes as long as a wrong password.
const DUMMY_HASH = await hashPassword(crypto.randomUUID());

app.post('/api/auth/login', async (req, res, next) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'email and password are required and must be strings' });
  }

  try {
    // Emails are stored in lower case, so this makes the comparison case-insensitive.
    const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
    // Always exactly one bcrypt comparison, whether the account exists or not.
    const passwordOk = await checkPassword(password, user ? user.passwordHash : DUMMY_HASH);
    if (!user || !passwordOk) {
      // Unknown email and wrong password: same status, same message, same header.
      return sendUnauthorized(res, 'Invalid email or password');
    }
    res.json({ token: signToken(user), user }); // toJSON removes passwordHash
  } catch (err) {
    handleDbError(err, res, next);
  }
});

// ---------------------------------------------------------------------------
// Everything registered below these lines needs a valid token. requireAuth is applied
// to path prefixes, so a route added later under one of them is protected automatically.
// ---------------------------------------------------------------------------
app.use('/api/me', requireAuth);
app.use('/api/books', requireAuth);
app.use('/api/authors', requireAuth);
app.use('/api/stats', requireAuth);
app.use('/api/crash', requireAuth);

// The user the token belongs to (never with the hash: toJSON removes it).
app.get('/api/me', async (req, res) => {
  res.json(req.user);
});

// ---------------------------------------------------------------------------
// Authors
// ---------------------------------------------------------------------------

app.get('/api/authors', async (req, res, next) => {
  try {
    // Same collation as the unique index, so the order ignores upper/lower case.
    const authors = await Author.find().collation({ locale: 'en', strength: 2 }).sort({ name: 1 });
    res.json(authors);
  } catch (err) {
    handleDbError(err, res, next);
  }
});

app.get('/api/authors/:id', validateId, async (req, res, next) => {
  try {
    const author = await Author.findById(req.params.id);
    if (!author) return res.status(404).json({ error: `Author ${req.params.id} not found` });
    res.json(author);
  } catch (err) {
    handleDbError(err, res, next);
  }
});

app.post('/api/authors', async (req, res, next) => {
  try {
    const author = await Author.create(pick(req.body, AUTHOR_FIELDS));
    res.status(201).location(`/api/authors/${author.id}`).json(author);
  } catch (err) {
    handleDbError(err, res, next);
  }
});

app.patch('/api/authors/:id', requireRole('admin'), validateId, async (req, res, next) => {
  try {
    const author = await Author.findById(req.params.id);
    if (!author) return res.status(404).json({ error: `Author ${req.params.id} not found` });
    author.set(pick(req.body, AUTHOR_FIELDS));
    await author.save(); // validates the whole document
    res.json(author);
  } catch (err) {
    handleDbError(err, res, next);
  }
});

app.delete('/api/authors/:id', requireRole('admin'), validateId, async (req, res, next) => {
  try {
    const author = await Author.findById(req.params.id);
    if (!author) return res.status(404).json({ error: `Author ${req.params.id} not found` });
    // MongoDB has no foreign keys: our own code keeps books from pointing to nobody.
    // Deliberately without an owner: an author is shared, so the books of *every* user count.
    const bookCount = await Book.countDocuments({ author: author._id });
    if (bookCount > 0) {
      return res.status(409).json({
        error: `Cannot delete ${author.name}: ${bookCount} book${bookCount === 1 ? ' still references' : 's still reference'} this author`,
      });
    }
    await author.deleteOne();
    res.status(204).end();
  } catch (err) {
    handleDbError(err, res, next);
  }
});

// ---------------------------------------------------------------------------
// Books: reading
// ---------------------------------------------------------------------------

const LIST_PARAMS = ['genre', 'read', 'author', 'tag', 'q', 'sort', 'order', 'limit', 'page'];
const SORT_FIELDS = ['title', 'year', 'rating', 'createdAt'];

// Escapes every character that has a meaning in a regular expression, so a search
// for "c++ (2nd)" looks for exactly that text instead of breaking the query.
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Checks the query string of GET /api/books and turns it into a MongoDB filter,
// a sort and paging values. Returns { error } for the first problem found.
function parseListQuery(query) {
  for (const [name, value] of Object.entries(query)) {
    if (!LIST_PARAMS.includes(name)) return { error: `Unknown query parameter "${name}"` };
    if (typeof value !== 'string') return { error: `Query parameter "${name}" must be given once` };
  }

  const filter = {};
  if (query.genre !== undefined) {
    if (!GENRES.includes(query.genre)) return { error: `genre must be one of: ${GENRES.join(', ')}` };
    filter.genre = query.genre;
  }
  if (query.read !== undefined) {
    if (query.read !== 'true' && query.read !== 'false') return { error: 'read must be true or false' };
    filter.read = query.read === 'true';
  }
  if (query.author !== undefined) {
    if (!isValidId(query.author)) return { error: 'author must be an author id' };
    filter.author = query.author;
  }
  if (query.tag !== undefined) {
    const tag = query.tag.trim().toLowerCase(); // tags are stored trimmed and in lower case
    if (tag === '' || tag.length > 20) return { error: 'tag must be 1 to 20 characters' };
    filter.tags = tag; // matches books whose tags array contains this tag
  }
  if (query.q !== undefined && query.q.trim() !== '') {
    filter.title = { $regex: escapeRegExp(query.q.trim()), $options: 'i' };
  }

  const sortField = query.sort ?? 'createdAt';
  if (!SORT_FIELDS.includes(sortField)) return { error: `sort must be one of: ${SORT_FIELDS.join(', ')}` };
  const order = query.order ?? 'asc';
  if (order !== 'asc' && order !== 'desc') return { error: 'order must be asc or desc' };
  const direction = order === 'asc' ? 1 : -1;
  // _id as a tie-breaker keeps the order (and therefore the pages) stable.
  const sort = { [sortField]: direction, _id: direction };

  const limit = query.limit === undefined ? 10 : Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) return { error: 'limit must be a whole number from 1 to 50' };
  const page = query.page === undefined ? 1 : Number(query.page);
  if (!Number.isInteger(page) || page < 1) return { error: 'page must be a whole number of at least 1' };

  return { value: { filter, sort, limit, page } };
}

app.get('/api/books', async (req, res, next) => {
  const { error, value } = parseListQuery(req.query);
  if (error) return res.status(400).json({ error });
  const { sort, limit, page } = value;
  // Every book query includes the owner: a user only ever sees their own books.
  const filter = { ...value.filter, owner: req.user._id };

  try {
    // The page and the total are independent queries, so they run at the same time.
    const [books, total] = await Promise.all([
      Book.find(filter)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('author', 'name'),
      Book.countDocuments(filter),
    ]);
    res.set('X-Total-Count', String(total)).json(books);
  } catch (err) {
    handleDbError(err, res, next);
  }
});

app.get('/api/books/:id', validateId, async (req, res, next) => {
  try {
    // Another user's book is "not found" too: the client cannot tell the two cases apart.
    const book = await Book.findOne({ _id: req.params.id, owner: req.user._id }).populate('author', 'name');
    if (!book) return res.status(404).json({ error: `Book ${req.params.id} not found` });
    res.json(book);
  } catch (err) {
    handleDbError(err, res, next);
  }
});

// ---------------------------------------------------------------------------
// Books: changing
// ---------------------------------------------------------------------------

const BOOK_FIELDS = ['title', 'author', 'year', 'genre', 'read', 'rating', 'tags'];
// What an optional field returns to when a PUT body leaves it out.
const BOOK_DEFAULTS = { genre: 'other', read: false, rating: null, tags: [] };

// MongoDB does not check references, so the API makes sure that `author` is the id
// of an author who exists. Returns an error message, or null when everything is fine.
async function checkAuthor(authorId) {
  if (authorId === undefined) return null; // a missing author is reported by the schema ("required")
  if (typeof authorId !== 'string' || !isValidId(authorId)) {
    return `author must be the id of an existing author (got ${JSON.stringify(authorId)})`;
  }
  const exists = await Author.exists({ _id: authorId });
  return exists ? null : `There is no author with id ${authorId}`;
}

app.post('/api/books', async (req, res, next) => {
  const fields = pick(req.body, BOOK_FIELDS);
  try {
    const authorError = await checkAuthor(fields.author);
    if (authorError) return res.status(400).json({ error: authorError });

    // The owner comes from the token, never from the body (pick() never copies "owner").
    const book = await Book.create({ ...fields, owner: req.user._id });
    await book.populate('author', 'name');
    res.status(201).location(`/api/books/${book.id}`).json(book);
  } catch (err) {
    handleDbError(err, res, next);
  }
});

// PUT replaces the book: the body must be complete, and optional fields that are left
// out go back to their defaults. find -> change -> save() so the schema validates it all.
app.put('/api/books/:id', validateId, async (req, res, next) => {
  const fields = pick(req.body, BOOK_FIELDS);
  try {
    const book = await Book.findOne({ _id: req.params.id, owner: req.user._id });
    if (!book) return res.status(404).json({ error: `Book ${req.params.id} not found` });

    const authorError = await checkAuthor(fields.author);
    if (authorError) return res.status(400).json({ error: authorError });

    for (const field of BOOK_FIELDS) {
      // A required field that is missing becomes undefined, so save() reports it as required.
      book.set(field, fields[field] !== undefined ? fields[field] : BOOK_DEFAULTS[field]);
    }
    await book.save();
    await book.populate('author', 'name');
    res.json(book);
  } catch (err) {
    handleDbError(err, res, next);
  }
});

// PATCH changes only the fields sent; save() then validates the whole merged book,
// so the rating rule also works when only `read` or only `rating` is sent.
app.patch('/api/books/:id', validateId, async (req, res, next) => {
  const fields = pick(req.body, BOOK_FIELDS);
  try {
    const book = await Book.findOne({ _id: req.params.id, owner: req.user._id });
    if (!book) return res.status(404).json({ error: `Book ${req.params.id} not found` });

    const authorError = await checkAuthor(fields.author);
    if (authorError) return res.status(400).json({ error: authorError });

    book.set(fields);
    await book.save();
    await book.populate('author', 'name');
    res.json(book);
  } catch (err) {
    handleDbError(err, res, next);
  }
});

app.delete('/api/books/:id', validateId, async (req, res, next) => {
  try {
    const book = await Book.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
    if (!book) return res.status(404).json({ error: `Book ${req.params.id} not found` });
    // 204 means "no content": end() sends the status with an empty body.
    res.status(204).end();
  } catch (err) {
    handleDbError(err, res, next);
  }
});

// ---------------------------------------------------------------------------
// Statistics: computed by MongoDB on every request, never stored
// ---------------------------------------------------------------------------

app.get('/api/stats', async (req, res, next) => {
  try {
    // Two small aggregation pipelines instead of loading every book into JavaScript.
    // $match first: the statistics only ever see the caller's own books.
    const mine = { $match: { owner: req.user._id } };
    const [[summary], genres] = await Promise.all([
      Book.aggregate([
        mine,
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            read: { $sum: { $cond: ['$read', 1, 0] } },
            averageRating: { $avg: '$rating' }, // $avg skips null ratings
          },
        },
      ]),
      Book.aggregate([mine, { $group: { _id: '$genre', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    ]);

    const total = summary?.total ?? 0;
    const read = summary?.read ?? 0;
    const average = summary?.averageRating ?? null; // null when no book is rated
    res.json({
      total,
      read,
      unread: total - read,
      averageRating: average === null ? null : Math.round(average * 10) / 10,
      // Only genres that have at least one book appear here.
      byGenre: Object.fromEntries(genres.map((g) => [g._id, g.count])),
    });
  } catch (err) {
    handleDbError(err, res, next);
  }
});

// Deliberate failure, kept on purpose to prove that an error thrown inside an
// async handler reaches the error middleware (documented in the README).
app.get('/api/crash', async (req, res) => {
  await Book.countDocuments({ owner: req.user._id });
  throw new Error('Deliberate crash to test the error-handling middleware');
});

// Any /api request that reached this point matched no route.
// (Express 5: app.use with a path prefix instead of the old app.get('*') wildcard.)
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error-handling middleware: four parameters, registered after every route.
// Express 5 forwards errors thrown (or rejected) inside async handlers here.
app.use((err, req, res, next) => {
  // A response was already (partly) sent: we cannot send a second one.
  // Log it and let Express's default handler close the connection.
  if (res.headersSent) {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} failed after the response was sent:`, err.message);
    return next(err);
  }
  // express.json() throws this when the body is not valid JSON.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: `Malformed JSON in request body: ${err.message}` });
  }
  // Other client errors from express.json() (body too large, bad charset...) keep their status.
  if (err.expose && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} failed:`, err);
  res.status(500).json({ error: 'Something went wrong' });
});

// Never print a password that may be part of the connection string.
const safeUri = (uri) => uri.replace(/\/\/[^@/]*@/, '//***@');

// Connect first, listen second: the API never accepts a request it cannot answer.
async function start() {
  checkSecretOrExit(); // before connecting and long before listening

  try {
    // A short timeout so a missing database is reported in seconds, not after 30 s.
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    // Builds the indexes (including the unique ones) before the first request.
    await Promise.all([Author.init(), Book.init()]);
  } catch (err) {
    console.error(`Could not connect to MongoDB at ${safeUri(MONGODB_URI)}: ${err.message}`);
    console.error('Is the database running? Start it with `docker compose up -d` in the repository root.');
    process.exit(1);
  }
  console.log(`Connected to MongoDB (${mongoose.connection.name})`);

  app.listen(PORT, () => {
    console.log(`Reading List API on http://localhost:${PORT} (allowed origin: ${CLIENT_ORIGIN})`);
  });
}

start();
