import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../AuthContext.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';

// One page for both: a toggle switches between logging in and creating an account.
export default function LoginPage() {
  const { user, login, register, notice, clearNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  // Where to go after logging in: the protected page the visitor originally asked for.
  const from = location.state?.from;
  const target = from ? `${from.pathname}${from.search ?? ''}` : '/';

  // Already signed in (e.g. the back button): nothing to do here.
  if (user) return <Navigate to={target} replace />;

  const isLogin = mode === 'login';

  function switchMode() {
    setMode(isLogin ? 'register' : 'login');
    setError(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    clearNotice();
    try {
      if (isLogin) {
        await login(email, password);
      } else {
        await register(email, password);
      }
      setPassword('');
      navigate(target, { replace: true });
    } catch (err) {
      setError(err); // the server's message, e.g. "Invalid email or password" or the 409
      setPending(false);
    }
  }

  return (
    <main className="auth-page">
      <h1>Reading List</h1>
      <form className="auth-form" onSubmit={handleSubmit}>
        <h2>{isLogin ? 'Log in' : 'Create an account'}</h2>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {!isLogin && <p className="hint">At least 8 characters.</p>}
        <ErrorMessage error={error} />
        <button type="submit" disabled={pending}>
          {pending ? 'Please wait…' : isLogin ? 'Log in' : 'Create account'}
        </button>
        <p className="switch-mode">
          {isLogin ? 'No account yet?' : 'Already registered?'}{' '}
          <button type="button" className="link" onClick={switchMode} disabled={pending}>
            {isLogin ? 'Create one' : 'Log in instead'}
          </button>
        </p>
      </form>
    </main>
  );
}
