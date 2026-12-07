# Assignment 11 – Multi-user Reading List (JWT, bcrypt, roles)

The Reading List from assignment 10 (Express 5 + Mongoose + MongoDB in Docker + React), now **multi-user**.
People register and log in, the API recognises them through a **JSON Web Token** sent in an
`Authorization: Bearer` header, every user works only with **their own books**, authors are shared, and
changing or deleting an author is reserved for **administrators**.

Only `bcrypt` and `jsonwebtoken` are used for authentication (no Passport, no sessions, no cookies). There is
no `dotenv`, no `express.Router`, no validation library and no Vite proxy.

## Requirements

- Docker with Docker Compose (MongoDB 8)
- Node.js (LTS; developed with Node 22.14) and npm

## Install and run

### 1. Database

```bash
docker compose up -d                              # from the repository root
docker compose exec mongo mongosh readinglist     # optional: a shell inside the container
```

`compose.yaml`: one `mongo` service, image `mongo:8`, port `127.0.0.1:27017:27017` (this computer only),
data in the named volume `mongo-data`.

### 2. Server (port 3000)

```bash
cd server
npm install
cp .env.example .env     # then put real values in .env (see below)
npm run seed             # users, authors and books (needs SEED_PASSWORD)
npm run seed-admin       # optional: create / replace the admin from ADMIN_EMAIL and ADMIN_PASSWORD
npm run dev              # node --env-file=.env --watch server.js   (or: npm start)
```

Every script loads `server/.env` with Node's `--env-file=.env`. `.env` is in `.gitignore` and is never
committed; `server/.env.example` documents every variable with placeholders.

| Variable         | Default / example                       | Meaning                                                    |
| ---------------- | --------------------------------------- | ---------------------------------------------------------- |
| `PORT`           | `3000`                                  | Port of the API                                            |
| `CLIENT_ORIGIN`  | `http://localhost:5173`                 | The only origin allowed by CORS                            |
| `MONGODB_URI`    | `mongodb://127.0.0.1:27017/readinglist` | Connection string (matches `compose.yaml`)                 |
| `JWT_SECRET`     | *(required, ≥ 32 characters)*           | HS256 signing secret. The server exits if it is missing or too short |
| `JWT_EXPIRES_IN` | `1h`                                    | Token lifetime: `3600` (seconds), `1h`, `15m`, `10s`…      |
| `SEED_PASSWORD`  | *(required by `npm run seed`)*          | Password of every account created by the seed              |
| `ADMIN_EMAIL`    | `admin@example.com`                     | Account created / replaced by `npm run seed-admin`         |
| `ADMIN_PASSWORD` | *(required by `npm run seed-admin`)*    | Its password (8 characters to 72 bytes)                    |

Generate a strong secret with Node's `crypto` module and paste it into `.env`:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Start-up checks, in this order: the secret (missing or shorter than 32 characters → clear message, exit code 1,
before anything listens), then the database connection (5 s timeout → message, exit code 1), then the indexes
(`Model.init()`), and only then `listen`.

```
$ JWT_SECRET=short node server.js
JWT_SECRET is only 5 characters long: set a random secret of at least 32 characters in server/.env (see .env.example).
$ echo $?
1
```

**Seeding.** `npm run seed` empties `users`, `authors` and `books`, re-syncs the indexes (this drops the old
`{ title, author }` index of assignment 10) and creates:

| Account                  | Role    | Books |
| ------------------------ | ------- | ----- |
| `alice@readinglist.test` | `user`  | 5 (fantasy, fiction, science, history; 4 rated, 3 with tags) |
| `bob@readinglist.test`   | `user`  | 5 (fiction, science; 2 rated, 3 with tags; he also has *Dune*, like Alice) |
| `admin@readinglist.test` | `admin` | 0     |

plus 5 authors. All three passwords are the value of `SEED_PASSWORD` (hashed with bcrypt); nothing secret is
in the source code. The script can be run again at any time and disconnects when it is done.

**Creating the administrator.** Administrators are never created through the API (a `role` in a request body
is ignored). They are created by `npm run seed` (above) or by `npm run seed-admin`, which creates the account
`ADMIN_EMAIL` with the role `admin`, or, if it already exists, replaces its password and makes it an admin. It
exits with a clear message when `ADMIN_EMAIL` or `ADMIN_PASSWORD` is missing:

```
$ npm run seed-admin
Created administrator admin@example.com
$ ADMIN_PASSWORD= npm run seed-admin
ADMIN_PASSWORD is missing: set it in server/.env (see .env.example).
```

### 3. Client (port 5173)

```bash
cd client
npm install
cp .env.example .env     # VITE_API_URL=http://localhost:3000
npm run dev
```

Open <http://localhost:5173> and log in with a seeded account, or create one with "Create one".

> On my machine port 3000 was used by another program, so the evidence below was recorded with
> `PORT=3001` (server `.env`) and `VITE_API_URL=http://localhost:3001` (client `.env`). Only the two `.env`
> files change for that.

## File organization

```
web-lab11/
├─ compose.yaml
├─ server/
│  ├─ models/
│  │  ├─ toJSON.js            Shared toJSON: id first; _id, __v and passwordHash removed
│  │  ├─ Book.js              + required owner (User ref); unique index { owner, title, author }
│  │  ├─ Author.js            Unchanged
│  │  └─ User.js              email (unique, lower case), passwordHash (select: false), role
│  ├─ middleware/
│  │  ├─ auth.js              signToken, requireAuth, requireRole(...roles), sendUnauthorized
│  │  ├─ validateId.js        400 for a malformed :id
│  │  └─ logger.js            method, URL, status, duration
│  ├─ config.js               Environment variables and the JWT_SECRET start-up check
│  ├─ passwords.js            bcrypt (cost 12) and the password rules (8 characters to 72 bytes)
│  ├─ server.js               Middleware order, auth routes, protected routes, 404, error middleware
│  ├─ seed.js                 npm run seed
│  ├─ seed-admin.js           npm run seed-admin
│  ├─ .env.example
│  ├─ package.json            express, cors, mongoose, bcrypt, jsonwebtoken (nothing else)
│  └─ package-lock.json
├─ client/
│  ├─ src/
│  │  ├─ api/
│  │  │  ├─ request.js        The only fetch: adds the Bearer token, calls the 401 handler
│  │  │  ├─ auth.js           login, register, getMe
│  │  │  ├─ books.js
│  │  │  └─ authors.js
│  │  ├─ components/          BookForm, BookItem, BookList, Controls, Pagination, StatsPanel,
│  │  │                       AuthorsPanel (admin-only buttons), ErrorMessage, UserBar
│  │  ├─ pages/
│  │  │  ├─ LoginPage.jsx     Log in / create account (mode toggle)
│  │  │  ├─ BooksPage.jsx     The reading list of the signed-in user
│  │  │  └─ AuthorsPage.jsx   Shared authors; rename / delete for admins
│  │  ├─ AuthContext.jsx      AuthProvider + useAuth: user, token, login, register, logout
│  │  ├─ ProtectedRoute.jsx   Redirects to /login and remembers the requested page
│  │  ├─ App.jsx              Routes
│  │  └─ main.jsx             BrowserRouter > AuthProvider > App
│  ├─ .env.example
│  ├─ index.html
│  └─ package.json            react, react-dom, react-router (+ Vite)
├─ .gitignore                 node_modules/, .env, dist/
└─ README.md
```

## Middleware order (server.js, top to bottom)

| # | Middleware | Why it is here |
| - | ---------- | -------------- |
| 1 | `requestLogger` | First, so every request is logged – also the ones rejected by the following middleware. It logs on `finish`, so it knows the final status. |
| 2 | `cors({ origin: CLIENT_ORIGIN, … })` | Before anything that can reject a request: the browser's `OPTIONS` preflight carries no token and must be answered with the CORS headers, not with a 401. |
| 3 | `express.json()` | Before the routes, so `req.body` exists; a malformed body becomes a 400 in the error middleware. |
| 4 | Public routes: `GET /api/health`, `POST /api/auth/register`, `POST /api/auth/login` | Registered **before** any `requireAuth` line, so they need no token. |
| 5 | `app.use('/api/me' \| '/api/books' \| '/api/authors' \| '/api/stats', requireAuth)` | Applied to path prefixes: every route registered below under these prefixes – also one added later – is protected automatically. |
| 6 | Per-route `requireRole('admin')` on `PATCH` / `DELETE /api/authors/:id` | Needs `req.user`, so it runs after `requireAuth`; authorization is checked before the input. |
| 7 | Per-route `validateId` on every `:id` route | A malformed id is a 400 before any database query. |
| 8 | Routes | |
| 9 | `app.use('/api', …)` 404 fallback | After all routes: anything under `/api` that matched nothing → `{ "error": "Not found" }`. |
| 10 | Error middleware `(err, req, res, next)` | Last: malformed JSON → 400 JSON; everything else → logged, `500 { "error": "Something went wrong" }`. |

What each auth middleware does:

- **`requireAuth`** reads `Authorization: Bearer <token>`, verifies it with `jwt.verify(token, JWT_SECRET,
  { algorithms: ['HS256'] })`, loads the user (`User.findById(payload.sub)`), sets `req.user` and calls
  `next()`. A missing header, a malformed, tampered or expired token, or a token whose user no longer exists is a
  **401** with `WWW-Authenticate: Bearer` and one generic message. Any other error (for example the database is
  down while loading the user) is passed on with `next(err)` and ends as a **500**, not a 401.
- **`requireRole(...roles)`** returns a middleware that answers **403** when `req.user.role` is not in the list.
  The role comes from the database, not from the token, so a role change takes effect immediately.
- **`validateId`** replaces every inline id check of assignment 10.
- **`requestLogger`** never logs a body (passwords) or the `Authorization` header (tokens).

## Users, tokens and passwords

**User** (`models/User.js`): `id`; `email` (required, trimmed, stored in lower case, must look like an email,
unique index); `passwordHash` (required, `select: false`, never returned: the shared `toJSON` removes it as
well); `role` (`user` or `admin`, default `user`); `createdAt`, `updatedAt`. There is no password field in the
database.

**Book** gained a required `owner` (a User reference). The unique index is now
`{ owner: 1, title: 1, author: 1 }` with a case-insensitive collation: the same title and author may exist
once per user (Alice and Bob both have *Dune*), but not twice for the same user.

**Registration** (`POST /api/auth/register`): `email` and `password` must be strings; the password must have at
least 8 characters and at most **72 bytes**. bcrypt only uses the first 72 bytes of its input and silently
ignores the rest, so two long passwords that start with the same 72 bytes would be "equal"; refusing longer
passwords avoids that surprise. The limit is in **bytes** (`Buffer.byteLength(password, 'utf8')`), not
characters: "ş" takes 2 bytes, an emoji 4. The password is hashed with bcrypt, cost **12**, and is never
logged or stored. A duplicate email is a **409** that comes from the unique index (error 11000), not from a
search before the insert. A `role` (or any other field) in the body is ignored.

**Login** (`POST /api/auth/login`): the email is compared in lower case. A missing or non-string field → 400.
An unknown email and a wrong password give the **same 401** (status, `WWW-Authenticate: Bearer`, body
`{ "error": "Invalid email or password" }`). For an unknown email the password is compared against a dummy
bcrypt hash of the same cost, so both cases take about the same time. Success → `{ "token": "...",
"user": { ... } }`.

**Token**: HS256, signed with `JWT_SECRET`; the payload is only `{ sub: <user id>, role, iat, exp }` – no email,
no hash. It expires after `JWT_EXPIRES_IN` (default one hour). Verification pins the algorithm.

## API and authorization

| Route | Who | Success | Errors |
| ----- | --- | ------- | ------ |
| `POST /api/auth/register` | Public | 201 user (no hash) | 400, 409 |
| `POST /api/auth/login` | Public | 200 `{ token, user }` | 400, 401 |
| `GET /api/me` | Authenticated | 200 user | 401 |
| `GET /api/books` (+ query options of assignment 10), `GET /api/books/:id` | Authenticated, **own books only** | 200 | 400, 401, 404 |
| `POST /api/books`, `PUT` / `PATCH` / `DELETE /api/books/:id` | Authenticated, **owner only** | 201 / 200 / 204 | 400, 401, 404, 409 |
| `GET /api/stats` | Authenticated; computed from the caller's books only | 200 | 401 |
| `GET /api/authors`, `GET /api/authors/:id`, `POST /api/authors` | Authenticated | 200 / 201 | 400, 401, 404, 409 |
| `PATCH /api/authors/:id`, `DELETE /api/authors/:id` | **Admin only** | 200 / 204 | 400, 401, 403, 404, 409 |

- **401** – no token, a malformed / tampered / expired token, or the user was deleted. Generic message,
  `WWW-Authenticate: Bearer`.
- **403** – authenticated, but the role does not allow it (a user deleting an author).
- **404** – a book that does not exist **or belongs to another user**; the client cannot tell the two apart.
- The owner is always `req.user._id`. An `owner` in a body is ignored on create and cannot be changed by PUT
  or PATCH (the routes only copy the editable fields).
- Every book query contains the owner: list and count (`{ ...filter, owner }`), one book, update and delete
  (`findOne` / `findOneAndDelete` with `{ _id, owner }`) and both statistics pipelines (`$match: { owner }`).
- Deleting an author who still has books of **any** user remains a 409 (that count deliberately has no owner,
  because authors are shared).
- The 404 fallback for unknown `/api` routes, the JSON answer for malformed JSON and the four-parameter error
  middleware are unchanged.

## The client

- **API module.** `src/api/request.js` is still the only place that calls `fetch`. It adds
  `Authorization: Bearer <token>` when a token is set, and when the API answers **401 to a request that carried
  a token** it calls the registered unauthorized handler. `src/api/auth.js` has `login`, `register` and `getMe`.
- **Session.** `AuthContext.jsx` provides `user`, `token`, `login`, `register` and `logout` through `useAuth()`.
  The session (`{ token, user }` – nothing else, never the password) is kept in `localStorage` under
  `readinglist.session`. It is read when the module loads – before React renders – and the token is handed to
  the request helper right then, so the first request of a reloaded page already carries it.
- **Expiry.** The unauthorized handler clears the session; `ProtectedRoute` then redirects to `/login`, which
  shows "Your session has expired. Please log in again." and returns the user to the page they were on after
  logging in again.
- **Pages.** `/login` has a toggle between "Log in" and "Create an account"; it shows the server's messages and
  disables the button while the request runs. `/` (books) and `/authors` are wrapped in `ProtectedRoute`, which
  sends visitors without a session to `/login` with the requested location in the navigation state.
- **Signed in.** Every protected page shows the email, the role and a "Log out" button.
- **Roles in the UI.** Only an administrator sees the buttons to rename or delete an author. This only mirrors
  the server's rule; if a normal user's request were sent anyway, the client would show the server's 403
  message like every other error.
- Books show the author's name; every failed request shows the server's message (and the `details` of a 400).
  The screen changes only after the server confirmed a change. User text is always rendered as text by React,
  never inserted as HTML.
