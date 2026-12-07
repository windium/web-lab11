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
$ ADMIN_EMAIL=head@readinglist.test npm run seed-admin
Created administrator head@readinglist.test
$ ADMIN_EMAIL=head@readinglist.test npm run seed-admin    # second time
Replaced administrator head@readinglist.test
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

## Testing evidence

### curl

Recorded with `curl -s --include` against the running server right after `npm run seed`. `Date`,
`Connection`, `Keep-Alive`, `ETag`, `Vary` and `X-Powered-By` headers are left out; everything else is exactly
what the server sent. `carol@example.com` and `mallory@example.com` were registered in the first requests;
`alice`, `bob` and `admin` are the seeded accounts. The tokens in the command lines are shortened to
their first 24 and last 8 characters to keep the lines readable; the full tokens were sent.

How the two special tokens were produced:

- **Tampered** – I took Carol's valid token, decoded the middle part (the payload, base64url), changed
  `"role":"user"` to `"role":"admin"`, encoded it again and put it back between the unchanged header and the
  unchanged signature. Its payload then read
  `{"sub":"6b1697640bf350d77fe9880e","role":"admin","iat":1796642663,"exp":1796646263}`.
- **Expired** – I started a second instance of the same server (same secret and database) with
  `JWT_EXPIRES_IN=2 PORT=3002 node --env-file=.env server.js`, logged in there (payload
  `{"sub":"…880e","role":"user","iat":1796642665,"exp":1796642667}` – two seconds), waited three seconds and
  sent that token to the normal server.

#### 1. 201 — register: the response has no hash

```http
$ curl -s --include -X POST http://localhost:3001/api/auth/register -H 'Content-Type: application/json' -d '{"email":"  Carol@Example.COM ","password":"correct horse battery"}'
HTTP/1.1 201 Created
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Location: /api/me
Content-Type: application/json; charset=utf-8
Content-Length: 153

{"id":"6b1697640bf350d77fe9880e","email":"carol@example.com","role":"user","createdAt":"2026-12-07T11:24:20.373Z","updatedAt":"2026-12-07T11:24:20.373Z"}

```

#### 2. 201 — register with an extra "role": "admin": still a normal user

```http
$ curl -s --include -X POST http://localhost:3001/api/auth/register -H 'Content-Type: application/json' -d '{"email":"mallory@example.com","password":"i-want-to-be-admin","role":"admin"}'
HTTP/1.1 201 Created
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Location: /api/me
Content-Type: application/json; charset=utf-8
Content-Length: 155

{"id":"6b1697650bf350d77fe9880f","email":"mallory@example.com","role":"user","createdAt":"2026-12-07T11:24:21.099Z","updatedAt":"2026-12-07T11:24:21.099Z"}

```

#### 3. 409 — duplicate email (from the unique index; the email is compared in lower case)

```http
$ curl -s --include -X POST http://localhost:3001/api/auth/register -H 'Content-Type: application/json' -d '{"email":"CAROL@example.com","password":"another password"}'
HTTP/1.1 409 Conflict
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 53

{"error":"An account with this email already exists"}

```

#### 4. 400 — invalid email

```http
$ curl -s --include -X POST http://localhost:3001/api/auth/register -H 'Content-Type: application/json' -d '{"email":"not-an-email","password":"long enough pw"}'
HTTP/1.1 400 Bad Request
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 79

{"error":"Validation failed","details":["email must be a valid email address"]}

```

#### 5. 400 — password too short

```http
$ curl -s --include -X POST http://localhost:3001/api/auth/register -H 'Content-Type: application/json' -d '{"email":"dave@example.com","password":"short"}'
HTTP/1.1 400 Bad Request
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 50

{"error":"password must be at least 8 characters"}

```

#### 6. 200 — login (token and user, no hash)

```http
$ curl -s --include -X POST http://localhost:3001/api/auth/login -H 'Content-Type: application/json' -d '{"email":"carol@example.com","password":"correct horse battery"}'
HTTP/1.1 200 OK
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 364

{"token":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2YjE2OTc2NDBiZjM1MGQ3N2ZlOTg4MGUiLCJyb2xlIjoidXNlciIsImlhdCI6MTc5NjY0MjY2MiwiZXhwIjoxNzk2NjQ2MjYyfQ.Eqw1hv8nw-TVfqJ66rb1EI7Y1ghDebiz9hxa6EGtfRs","user":{"id":"6b1697640bf350d77fe9880e","email":"carol@example.com","role":"user","createdAt":"2026-12-07T11:24:20.373Z","updatedAt":"2026-12-07T11:24:20.373Z"}}

```

#### 7. 401 — wrong password

```http
$ curl -s --include -X POST http://localhost:3001/api/auth/login -H 'Content-Type: application/json' -d '{"email":"carol@example.com","password":"wrong horse battery"}'
HTTP/1.1 401 Unauthorized
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 37

{"error":"Invalid email or password"}

```

#### 8. 401 — unknown email (same status, header and body as the wrong password)

```http
$ curl -s --include -X POST http://localhost:3001/api/auth/login -H 'Content-Type: application/json' -d '{"email":"nobody@example.com","password":"wrong horse battery"}'
HTTP/1.1 401 Unauthorized
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 37

{"error":"Invalid email or password"}

```

#### 9. 400 — login with a missing field

```http
$ curl -s --include -X POST http://localhost:3001/api/auth/login -H 'Content-Type: application/json' -d '{"email":"carol@example.com"}'
HTTP/1.1 400 Bad Request
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 63

{"error":"email and password are required and must be strings"}

```

#### 10. 200 — GET /api/me with the token

```http
$ curl -s --include http://localhost:3001/api/me -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…xEtTTJe8'
HTTP/1.1 200 OK
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 153

{"id":"6b1697640bf350d77fe9880e","email":"carol@example.com","role":"user","createdAt":"2026-12-07T11:24:20.373Z","updatedAt":"2026-12-07T11:24:20.373Z"}

```

#### 11. 401 — GET /api/me without a token

```http
$ curl -s --include http://localhost:3001/api/me
HTTP/1.1 401 Unauthorized
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 70

{"error":"Authentication required: missing, invalid or expired token"}

```

#### 12. 401 — tampered token (role changed to admin in the payload, signature unchanged)

```http
$ curl -s --include http://localhost:3001/api/me -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…xEtTTJe8'
HTTP/1.1 401 Unauthorized
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 70

{"error":"Authentication required: missing, invalid or expired token"}

```

#### 13. 401 — expired token (issued with JWT_EXPIRES_IN=2, used 3 seconds later)

```http
$ curl -s --include http://localhost:3001/api/me -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…dHfd04vI'
HTTP/1.1 401 Unauthorized
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 70

{"error":"Authentication required: missing, invalid or expired token"}

```

#### 14. 200 — Bob reads his own book

```http
$ curl -s --include http://localhost:3001/api/books/6b16975fbda71ba44eb03ba7 -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…Tm0UVT5o'
HTTP/1.1 200 OK
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 307

{"id":"6b16975fbda71ba44eb03ba7","owner":"6b16975fbda71ba44eb03b99","title":"Pale Blue Dot","author":{"id":"6b16975fbda71ba44eb03b9d","name":"Carl Sagan"},"year":1994,"genre":"science","read":false,"rating":null,"tags":["space"],"createdAt":"2026-12-07T11:24:15.434Z","updatedAt":"2026-12-07T11:24:15.434Z"}

```

#### 15. 404 — Alice asks for the same book (owned by Bob)

```http
$ curl -s --include http://localhost:3001/api/books/6b16975fbda71ba44eb03ba7 -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…P8VdrOL8'
HTTP/1.1 404 Not Found
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 51

{"error":"Book 6b16975fbda71ba44eb03ba7 not found"}

```

#### 16. 404 — Alice tries to delete Bob's book

```http
$ curl -s --include -X DELETE http://localhost:3001/api/books/6b16975fbda71ba44eb03ba7 -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…P8VdrOL8'
HTTP/1.1 404 Not Found
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 51

{"error":"Book 6b16975fbda71ba44eb03ba7 not found"}

```

#### 17. 201 — Alice creates a book with Bob's id as owner in the body: the owner is Alice (6b16975fbda71ba44eb03b98)

```http
$ curl -s --include -X POST http://localhost:3001/api/books -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…P8VdrOL8' -H 'Content-Type: application/json' -d '{"title":"Dune Messiah","author":"6b16975fbda71ba44eb03b9c","year":1969,"genre":"fiction","owner":"6b16975fbda71ba44eb03b99"}'
HTTP/1.1 201 Created
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Location: /api/books/6b16976f0bf350d77fe98812
Content-Type: application/json; charset=utf-8
Content-Length: 302

{"id":"6b16976f0bf350d77fe98812","owner":"6b16975fbda71ba44eb03b98","title":"Dune Messiah","author":{"id":"6b16975fbda71ba44eb03b9c","name":"Frank Herbert"},"year":1969,"genre":"fiction","read":false,"rating":null,"tags":[],"createdAt":"2026-12-07T11:24:31.981Z","updatedAt":"2026-12-07T11:24:31.981Z"}

```

#### 18. 200 — PATCH cannot move the book to Bob either (owner in the body is ignored)

```http
$ curl -s --include -X PATCH http://localhost:3001/api/books/6b16976f0bf350d77fe98812 -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…P8VdrOL8' -H 'Content-Type: application/json' -d '{"owner":"6b16975fbda71ba44eb03b99","read":true,"rating":4}'
HTTP/1.1 200 OK
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 298

{"id":"6b16976f0bf350d77fe98812","owner":"6b16975fbda71ba44eb03b98","title":"Dune Messiah","author":{"id":"6b16975fbda71ba44eb03b9c","name":"Frank Herbert"},"year":1969,"genre":"fiction","read":true,"rating":4,"tags":[],"createdAt":"2026-12-07T11:24:31.981Z","updatedAt":"2026-12-07T11:24:32.644Z"}

```

#### 19. 409 — the same title and author twice for the same user

```http
$ curl -s --include -X POST http://localhost:3001/api/books -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…P8VdrOL8' -H 'Content-Type: application/json' -d '{"title":"dune","author":"6b16975fbda71ba44eb03b9c","year":1965}'
HTTP/1.1 409 Conflict
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 66

{"error":"You already have a book with this title by this author"}

```

#### 20. 403 — a normal user deletes an author

```http
$ curl -s --include -X DELETE http://localhost:3001/api/authors/6b16975fbda71ba44eb03b9f -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…P8VdrOL8'
HTTP/1.1 403 Forbidden
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 43

{"error":"Only admin accounts may do this"}

```

#### 21. 409 — the administrator deletes an author who still has a book (Bob's)

```http
$ curl -s --include -X DELETE http://localhost:3001/api/authors/6b16975fbda71ba44eb03b9f -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…YOWENgko'
HTTP/1.1 409 Conflict
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 73

{"error":"Cannot delete Ted Chiang: 1 book still references this author"}

```

#### 22. 204 — the administrator deletes an author without books (created by Alice just before)

```http
$ curl -s --include -X DELETE http://localhost:3001/api/authors/6b1697710bf350d77fe98814 -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…YOWENgko'
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location


```

#### 23. 200 — GET /api/stats for Alice

```http
$ curl -s --include http://localhost:3001/api/stats -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…P8VdrOL8'
HTTP/1.1 200 OK
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 111

{"total":6,"read":5,"unread":1,"averageRating":4.4,"byGenre":{"fantasy":1,"fiction":3,"history":1,"science":1}}

```

#### 24. 200 — GET /api/stats for Bob (different books, different numbers)

```http
$ curl -s --include http://localhost:3001/api/stats -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5…Tm0UVT5o'
HTTP/1.1 200 OK
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 85

{"total":5,"read":2,"unread":3,"averageRating":3,"byGenre":{"fiction":4,"science":1}}

```

#### 25. Preflight sent by the browser before a call with the Authorization header (reproduced with the same request headers)

```http
$ curl -s --include -X OPTIONS http://localhost:3001/api/authors/6b16975fbda71ba44eb03b9f -H 'Origin: http://localhost:5173' -H 'Access-Control-Request-Method: PATCH' -H 'Access-Control-Request-Headers: authorization,content-type'
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Allow-Methods: GET,HEAD,PUT,PATCH,POST,DELETE
Access-Control-Allow-Headers: authorization,content-type
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Length: 0


```


In request 17 the body named Bob (`6b16975fbda71ba44eb03b99`) as the owner, but the stored owner is Alice
(`6b16975fbda71ba44eb03b98`, the user of the token). Requests 7 and 8 differ only in the email; their status
line, headers and body are identical.

A database error while `requireAuth` loads the user is not a 401: I stopped MongoDB
(`docker compose stop`) and sent a valid token:

```http
$ curl -s --include http://localhost:3001/api/me -H 'Authorization: Bearer eyJ…'
HTTP/1.1 500 Internal Server Error
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 32

{"error":"Something went wrong"}
```

The server log showed `GET /api/me -> 500 (5005.4 ms)` (the 5 s server-selection timeout) and the error
details; after `docker compose start` the same token answered 200 again.

### mongosh (inside the container)

```
readinglist> db.users.findOne()
{
  _id: ObjectId('6b16975fbda71ba44eb03b99'),
  email: 'bob@readinglist.test',
  passwordHash: '$2b$12$j6IsjFJNeA6WGq3oPXNmZOukJ8xl29Mo2NevHdR0WNO0tJlHRk0dC',
  role: 'user',
  createdAt: ISODate('2026-12-07T11:24:15.159Z'),
  updatedAt: ISODate('2026-12-07T11:24:15.159Z'),
  __v: 0
}

readinglist> db.books.findOne()
{
  _id: ObjectId('6b16975fbda71ba44eb03ba1'),
  owner: ObjectId('6b16975fbda71ba44eb03b98'),
  title: 'The Left Hand of Darkness',
  author: ObjectId('6b16975fbda71ba44eb03b9b'),
  year: 1969,
  genre: 'fiction',
  read: true,
  rating: 4,
  tags: [ 'sci-fi' ],
  createdAt: ISODate('2026-12-07T11:24:15.434Z'),
  updatedAt: ISODate('2026-12-07T11:24:15.434Z'),
  __v: 0
}

readinglist> db.books.getIndexes().map(i => ({ name: i.name, key: i.key, unique: i.unique }))
[
  { name: '_id_', key: { _id: 1 }, unique: undefined },
  {
    name: 'owner_1_title_1_author_1',
    key: { owner: 1, title: 1, author: 1 },
    unique: true
  }
]

```

- **`db.users.findOne()`** – what is stored: the email (lower case), the **bcrypt hash** in `passwordHash`,
  the role and the timestamps. What is not stored: the password itself, in any form other than the hash. The
  hash `$2b$12$…` contains the algorithm version (`2b`), the cost (`12`) and the 22-character salt, followed
  by the hash. It is never sent by the API: `select: false` keeps it out of queries and `toJSON` removes it.
- **`db.books.findOne()`** – the book stores two references as plain ObjectIds: `owner` (the user who owns
  it, set from the token) and `author`. The API populates the author's name when it answers; the owner is only
  used to filter.
- **`db.books.getIndexes()`** – the unique index is now `owner_1_title_1_author_1` (the old
  `title_1_author_1` of assignment 10 is gone after `npm run seed`, which calls `syncIndexes()`).

### Preflight (browser Network tab)

In Chrome, logged in as the administrator on `/authors`, I renamed an author to an existing name. The
Network panel listed two requests to the same URL:

| # | Method | URL | Status |
| - | ------ | --- | ------ |
| 1 | `OPTIONS` | `http://localhost:3001/api/authors/6b16965158cf5e6f5b3fa527` | 204 (preflight) |
| 2 | `PATCH`   | `http://localhost:3001/api/authors/6b16965158cf5e6f5b3fa527` | 409 (the real request) |

The `PATCH` is cross-origin (5173 → 3001) and carries `Authorization` and `Content-Type: application/json`,
neither of which is a "simple" header, so the browser first asked with `OPTIONS` whether that is allowed
(`Access-Control-Request-Method: PATCH`, `Access-Control-Request-Headers: authorization,content-type`). The
preflight carries **no token**, which is why `cors` must answer it before `requireAuth`. The response headers
that allowed the real request were (reproduced with curl using the same request headers, request 25 above):

```
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Allow-Methods: GET,HEAD,PUT,PATCH,POST,DELETE
Access-Control-Allow-Headers: authorization,content-type
```

## Reasoning questions

**1. Order.** I moved `app.use(cors(...))` below the `requireAuth` lines, restarted the server and reloaded
the books page while logged in. The page showed "Cannot reach the API … blocked by CORS (Failed to fetch)" for
the authors, the books and the statistics. The first requests to fail were the **`OPTIONS` preflights**: the
server log showed `OPTIONS /api/authors -> 401`, `OPTIONS /api/books?… -> 401`, `OPTIONS /api/stats -> 401`,
and Chrome's network log marked the real `GET`s as failed with `CORS (PreflightMissingAllowOriginHeader)`. The
browser sends the preflight *without* the Authorization header, so `requireAuth` answered 401 before `cors` could
add `Access-Control-Allow-Origin`; without that header the browser refuses to send the real request at all. My
client did not even log out, because JavaScript never sees a response blocked by CORS. With `cors` back in
front, the same preflights answer 204 with the CORS headers.

**2. Hashing.** SHA-256 is designed to be fast: a GPU computes billions per second, so a stolen database of
SHA-256 hashes can be brute-forced quickly. bcrypt is slow on purpose, salts every hash automatically and has a
cost factor to make it slower as hardware gets faster. On my computer, three hashes each took 196 / 109 / 158 ms
with cost 10, 358 / 405 / 483 ms with cost 12 and 1893 / 2202 / 2030 ms with cost 14 – each +1 doubles the
work, so 14 is about 16× slower than 10. For an attacker that means 16× fewer guesses per second for every
password; for my login route it means every login (and every registration) blocks for about 2 s of CPU, which
is too slow for users and makes it easy to overload the server, so I kept cost 12 (~0.4 s).

**3. Tampering.** I changed `role` to `admin` in the payload of Carol's valid token and kept the original
signature. The server answered **401** (request 12), and `jwt.verify` in a scratch script threw
`JsonWebTokenError: invalid signature`: the signature is an HMAC of the header *and* the payload with the
secret, so changing one character of the payload makes it wrong, and without the secret nobody can compute the
new one. `jwt.decode` on the same token simply returned `{"sub":"…880e","role":"admin",…}` – it only base64-decodes
the payload and checks nothing (not the signature, not the expiry). Anyone can write any payload, so a decision
based on `jwt.decode` would let every user make themself an administrator. (I also tried a token with
`alg: "none"`: `jwt.verify` with `algorithms: ['HS256']` refused it with "jwt signature is required".)

**4. Status codes.**
- **401** – `GET /api/me` with no token or an expired one (requests 11, 13). The server does not know who is
  calling, so it can neither forbid (403 would claim it knows who you are and that you are not allowed) nor
  say "not found" (404 would hide that logging in would help).
- **403** – Alice (a valid user) deletes an author (request 20). She is authenticated, so 401 would be wrong
  (logging in again changes nothing), and the author exists, so 404 would be a lie; she is simply not allowed.
- **404** – Alice asks for Bob's book (request 15). 403 would confirm that a book with this id exists (and
  belongs to someone else), and 401 would be wrong because she is authenticated. For Alice that book does not
  exist, exactly like a random id.

**5. Login messages.** I compared a wrong password for `carol@example.com` with the unknown email
`nobody@example.com` five times each. Identical: the status (401), the headers (the hash of the two header
blocks without `Date` was the same) and the body `{"error":"Invalid email or password"}`. Times: wrong password
0.53 / 0.63 / 0.56 / 0.47 / 0.55 s, unknown email 0.62 / 0.65 / 0.41 / 0.64 / 0.53 s – they overlap, because
the unknown email is also compared against a dummy bcrypt hash of the same cost (without it the unknown email
would answer in a few milliseconds). What can still leak: **registration** answers 409 "An account with this
email already exists", so anyone can test whether an email is registered there; small timing differences (a
database hit vs. miss) could still be measured with many requests; and without rate limiting nothing stops
someone from trying many emails.

**6. Logout.** In the browser (logged in as Bob) I kept the token from `localStorage`, clicked "Log out" – the
app went to `/login` and `localStorage` no longer had the session – and then sent the old token to
`GET /api/me` (with `fetch` from the page, the same request as curl): **200** with Bob's account. Logging out
only makes *this browser* forget the token; the token itself is still correctly signed and not expired, and
the server keeps no list of sessions, so it accepts it until `exp`. To really invalidate it, the server would
need state: a deny-list of revoked token ids (`jti`) checked in `requireAuth` until they expire, or a
per-user "token version" / "valid after" timestamp stored in the user document and compared with `iat`, plus
short-lived access tokens with refresh tokens.

**7. Token storage.** The client keeps `{ token, user }` in `localStorage`. Any JavaScript running on the page
can read it, so a single **XSS** (for example user text inserted as HTML, or a compromised npm package) can
steal the token and use it from anywhere until it expires. React escaping all text and never using
`dangerouslySetInnerHTML` reduces that risk but does not remove it. In an **httpOnly cookie** JavaScript could not
read the token at all, so XSS could no longer steal it (it could still act from inside the page). The new problem
is **CSRF**: the browser attaches cookies automatically, so another site could make the user's browser send
requests to the API; that needs `SameSite` cookies and/or CSRF tokens, and cross-origin cookies also need
`credentials: 'include'` and `Access-Control-Allow-Credentials` in CORS.

## Self-study notes

- **bcrypt's 72 bytes.** bcrypt's key setup (Eksblowfish) uses the password as a key of at most 72 bytes; the
  `bcrypt` package documents that longer input is truncated. I enforce it with
  `Buffer.byteLength(password, 'utf8') > 72` → 400, because `password.length` counts UTF-16 code units, not
  bytes (40 × "ş" is 40 characters but 80 bytes, and was rejected).
- **Removing the timing difference.** `passwords.js` + the login route: when no user is found, `bcrypt.compare`
  still runs against `DUMMY_HASH` (a real cost-12 hash of a random UUID created at start-up), so every login costs
  exactly one bcrypt comparison.
- **Strong secret.** `crypto.randomBytes(48).toString('base64url')` gives 64 characters from 384 random bits,
  well above the 32-character minimum the server checks at start-up. `crypto.randomUUID()` is used for the
  dummy password.
- **`jwt.verify` options and errors.** `algorithms: ['HS256']` pins the algorithm (a token claiming `none` or
  another algorithm is rejected). Errors: `TokenExpiredError` (past `exp`, has `expiredAt`), `NotBeforeError`
  (before `nbf`) and `JsonWebTokenError` (bad signature, malformed token, wrong algorithm). The first two are
  subclasses of `JsonWebTokenError` (`instanceof` was `true` in my test), so `requireAuth` turns any
  `JsonWebTokenError` into a 401 and passes everything else on as a 500. `expiresIn` accepts seconds as a number
  or strings like `"1h"`; a numeric *string* would mean milliseconds, so `config.js` converts `"3600"` to a number.
- **`WWW-Authenticate`.** HTTP (RFC 9110) says a 401 response must include `WWW-Authenticate` naming the
  authentication scheme the client should use – here `Bearer` (RFC 6750). It tells the client "send a bearer
  token"; a 403 does not include it, because authenticating again would not help.
- **Expired token for tests.** A second server instance with `JWT_EXPIRES_IN=2` issued a two-second token
  (request 13); in a scratch script `jwt.sign(…, { expiresIn: 1 })` and a 1.5 s wait gave
  `TokenExpiredError: jwt expired`.
- **Refresh tokens (not implemented).** Instead of one long-lived token, the server issues a short-lived access
  token (minutes) and a long-lived refresh token that is stored on the server side (or with a version), usually
  in an httpOnly cookie. When the access token expires, the client sends the refresh token to get a new pair. A
  stolen access token is useful only for minutes, and logging out / revoking means deleting the refresh token
  on the server.

## Challenges

- **Where to put `requireAuth`.** A single `app.use('/api', requireAuth)` would also have protected the 404
  fallback (an unknown route would answer 401 instead of 404). Protecting explicit prefixes after the public
  routes, with `cors` first, keeps every status code right – the order experiment showed clearly why `cors`
  must come first.
- **The first request after a reload.** If the token were given to the request helper inside a `useEffect` of
  the provider, the child pages' effects (which run first) would send their first requests without it. Reading
  `localStorage` when `AuthContext.jsx` is loaded solved it.
- **The old unique index.** The database from assignment 10 still had the `{ title, author }` unique index,
  which would refuse Bob's *Dune* next to Alice's. `Model.init()` only creates missing indexes and never drops
  old ones, so the seed script calls `syncIndexes()`, which drops indexes that are no longer in the schema
  (`getIndexes()` above shows only the new one).
- **A reseed logs everyone out.** Reseeding creates users with new ids, so tokens issued before point to users
  that no longer exist; the browser got a 401 and correctly showed "Your session has expired" – a nice test of
  the "user no longer exists" rule.
- **`runValidators`-free design kept.** PUT/PATCH still use find → change → `save()`, now with
  `findOne({ _id, owner })` instead of `findById`, so the owner check and the validation come for free together.
