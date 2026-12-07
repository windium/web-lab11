// The shared fetch helper. The only file in the client that calls fetch;
// books.js, authors.js and auth.js build on it, and components only use those.

const BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

// The current token, kept in memory here so every request can send it. AuthContext sets it
// (also before the first request after a page reload) and clears it on logout.
let authToken = null;
// Called when the API answers 401 to a request that carried a token (expired, tampered,
// or the account was deleted). AuthContext registers a handler that logs the user out.
let unauthorizedHandler = null;

export function setAuthToken(token) {
  authToken = token || null;
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

// Sends one request and returns { data, headers }. Throws an Error with the server's
// message (and `details` for a 400 validation response) when the answer is not 2xx.
export async function request(path, { method = 'GET', body, signal } = {}) {
  const options = { method, signal, headers: {} };

  // Remember whether this request carried a token: a 401 only means "session expired"
  // when we actually sent one (a wrong password at login is a 401 without a token).
  const sentToken = authToken !== null;
  if (sentToken) options.headers.Authorization = `Bearer ${authToken}`;

  // Only send Content-Type when there actually is a body.
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, options);
  } catch (err) {
    if (err.name === 'AbortError') throw err; // let callers ignore cancelled requests
    // fetch only rejects for network problems, and the browser hides the details of
    // a CORS failure from JavaScript, so both end up here.
    throw new Error(
      `Cannot reach the API at ${BASE_URL}: the server is down or the request was blocked by CORS (${err.message})`,
    );
  }

  // 204 No Content: there is no body to parse.
  if (response.status === 204) return { data: null, headers: response.headers };

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (response.status === 401 && sentToken && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (!response.ok) {
    // Turn the server's { error, details } into an Error the UI can show.
    const message = data && typeof data.error === 'string' ? data.error : `Request failed with status ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.details = data && Array.isArray(data.details) ? data.details : [];
    throw error;
  }

  return { data, headers: response.headers };
}

// Builds "?genre=fiction&q=..." safely: URLSearchParams encodes every value.
// Empty values are left out so the server uses its defaults.
export function toQueryString(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.append(key, String(value));
    }
  });
  const query = search.toString();
  return query ? `?${query}` : '';
}
