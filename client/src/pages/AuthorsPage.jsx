import { useEffect, useState } from 'react';
import { createAuthor, deleteAuthor, listAuthors, updateAuthor } from '../api/authors.js';
import { useAuth } from '../AuthContext.jsx';
import AuthorsPanel from '../components/AuthorsPanel.jsx';
import UserBar from '../components/UserBar.jsx';

// Authors are shared by all users: everyone may list and add them,
// only an administrator may rename or delete them.
export default function AuthorsPage() {
  const { user } = useAuth();
  const [authors, setAuthors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listAuthors({ signal: controller.signal })
      .then((data) => {
        setAuthors(data);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setError(err.message);
        setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  // Each handler waits for the server; the list is reloaded only after it confirmed.
  const reload = () => setReloadKey((key) => key + 1);

  async function handleCreate(author) {
    await createAuthor(author);
    reload();
  }

  async function handleUpdate(id, changes) {
    await updateAuthor(id, changes);
    reload();
  }

  async function handleDelete(id) {
    await deleteAuthor(id); // 409 when the author still has books (of any user)
    reload();
  }

  return (
    <main className="app">
      <UserBar />
      <header>
        <h1>Authors</h1>
        <p className="subtitle">
          {loading ? 'Loading…' : `${authors.length} author${authors.length === 1 ? '' : 's'}`}
          {user.role !== 'admin' && ' · only administrators can rename or delete authors'}
        </p>
      </header>
      {error && (
        <p className="state state-error" role="alert">
          Could not load authors: {error}
        </p>
      )}
      <AuthorsPanel
        authors={authors}
        isAdmin={user.role === 'admin'}
        onCreate={handleCreate}
        onUpdate={handleUpdate}
        onDelete={handleDelete}
      />
    </main>
  );
}
