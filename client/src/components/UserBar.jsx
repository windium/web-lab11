import { NavLink, useNavigate } from 'react-router';
import { useAuth } from '../AuthContext.jsx';

// Top bar of every protected page: navigation, who is signed in, and log out.
export default function UserBar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout(); // forgets the token in this browser (see README: the token itself stays valid)
    navigate('/login', { replace: true });
  }

  return (
    <header className="user-bar">
      <nav>
        <NavLink to="/" end>
          Books
        </NavLink>
        <NavLink to="/authors">Authors</NavLink>
      </nav>
      <div className="signed-in">
        <span>
          Signed in as <strong>{user.email}</strong> <span className={`role role-${user.role}`}>{user.role}</span>
        </span>
        <button type="button" onClick={handleLogout}>
          Log out
        </button>
      </div>
    </header>
  );
}
