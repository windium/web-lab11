// Authentication calls. The password is only ever sent in a POST body, never in a URL,
// and nothing here logs it.
import { request } from './request.js';

// Returns { token, user }.
export async function login(email, password) {
  return (await request('/api/auth/login', { method: 'POST', body: { email, password } })).data;
}

// Returns the new user (201). The caller logs in afterwards to get a token.
export async function register(email, password) {
  return (await request('/api/auth/register', { method: 'POST', body: { email, password } })).data;
}

// The user the current token belongs to.
export async function getMe({ signal } = {}) {
  return (await request('/api/me', { signal })).data;
}
