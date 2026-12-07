import { Navigate, useLocation } from 'react-router';
import { useAuth } from './AuthContext.jsx';

// Visitors without a session are sent to the login page. The page they asked for travels
// along in the navigation state, so the login page can send them back to it afterwards.
export default function ProtectedRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return children;
}
