import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as authApi from './api/auth.js';
import { setAuthToken, setUnauthorizedHandler } from './api/request.js';

// The session kept between page reloads. Only the token and the user object are stored:
// never the password.
const STORAGE_KEY = 'readinglist.session';

const SESSION_EXPIRED = 'Your session has expired. Please log in again.';

function readStoredSession() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (typeof parsed?.token === 'string' && parsed.user && typeof parsed.user === 'object') {
      return { token: parsed.token, user: parsed.user };
    }
  } catch {
    // Unreadable value: treat it as "no session".
  }
  return null;
}

function writeStoredSession(session) {
  if (session) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: session.token, user: session.user }));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

// Read once when this module is loaded, before React renders anything. The request helper
// therefore already has the token when the first component of a reloaded page asks for data.
const initialSession = readStoredSession();
setAuthToken(initialSession?.token ?? null);

// The request helper calls this on a 401 for a request that carried a token. It is
// registered here, at module level, so it is in place even for the very first request
// It ends the session right away (storage and token) and then tells the mounted
// AuthProvider, which re-renders: ProtectedRoute redirects to the login page, where the
// "session expired" message is shown.
let notifyProvider = null;
setUnauthorizedHandler(() => {
  writeStoredSession(null);
  setAuthToken(null);
  notifyProvider?.();
});

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(initialSession);
  const [notice, setNotice] = useState(null);

  // Connect the module-level 401 handler to this provider's state. A response can only
  // arrive after the first render's effects have run, so this is in place in time.
  useEffect(() => {
    notifyProvider = () => {
      setSession(null);
      setNotice(SESSION_EXPIRED);
    };
    return () => {
      notifyProvider = null;
    };
  }, []);

  const saveSession = useCallback((next) => {
    writeStoredSession(next);
    setAuthToken(next?.token ?? null);
    setSession(next);
  }, []);

  const login = useCallback(
    async (email, password) => {
      const { token, user } = await authApi.login(email, password);
      saveSession({ token, user });
      setNotice(null);
      return user;
    },
    [saveSession],
  );

  // Registration answers 201 with the user but no token, so log in right after it.
  const register = useCallback(
    async (email, password) => {
      await authApi.register(email, password);
      return login(email, password);
    },
    [login],
  );

  const logout = useCallback(() => {
    saveSession(null);
    setNotice(null);
  }, [saveSession]);

  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      token: session?.token ?? null,
      login,
      register,
      logout,
      notice,
      clearNotice,
    }),
    [session, login, register, logout, notice, clearNotice],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
