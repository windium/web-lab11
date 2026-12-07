import { useState } from 'react';
import ErrorMessage from './ErrorMessage.jsx';

const EMPTY_AUTHOR = { name: '', born: '' };

// Small form to add an author (any signed-in user) and the list of authors. Only an
// administrator sees the buttons to rename or delete an author: this mirrors the server's
// rule, it does not replace it. If such a request is sent anyway, the server's 403 message
// is shown. The list only changes after the server confirmed the change.
export default function AuthorsPanel({ authors, isAdmin, onCreate, onUpdate, onDelete }) {
  const [values, setValues] = useState(EMPTY_AUTHOR);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [editing, setEditing] = useState(null); // { id, name } while renaming
  const [saving, setSaving] = useState(false);

  const update = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await onCreate({ name: values.name, born: values.born.trim() === '' ? undefined : Number(values.born) });
      setValues(EMPTY_AUTHOR);
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  }

  async function handleDelete(author) {
    if (!window.confirm(`Delete the author ${author.name}?`)) return;
    setDeletingId(author.id);
    setError(null);
    try {
      await onDelete(author.id);
    } catch (err) {
      // 409: the author still has books. The server's message says how many.
      setError(err);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRename(event) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onUpdate(editing.id, { name: editing.name });
      setEditing(null);
    } catch (err) {
      setError(err); // 400 details, 409 duplicate name, or 403 for a non-admin
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="authors">
      <h2>Authors</h2>
      <form className="author-form" onSubmit={handleSubmit}>
        <label>
          Name
          <input value={values.name} onChange={update('name')} required />
        </label>
        <label>
          Born
          <input type="number" inputMode="numeric" value={values.born} onChange={update('born')} />
        </label>
        <button type="submit" disabled={pending}>
          {pending ? 'Adding…' : 'Add author'}
        </button>
      </form>
      <ErrorMessage error={error} />
      <ul className="author-list">
        {authors.map((author) =>
          editing?.id === author.id ? (
            <li key={author.id}>
              <form className="rename-form" onSubmit={handleRename}>
                <input
                  aria-label={`New name for ${author.name}`}
                  value={editing.name}
                  onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                  required
                />
                <button type="submit" className="small" disabled={saving}>
                  {saving ? '…' : 'Save'}
                </button>
                <button type="button" className="small" onClick={() => setEditing(null)} disabled={saving}>
                  Cancel
                </button>
              </form>
            </li>
          ) : (
            <li key={author.id}>
              <span>
                {author.name}
                {author.born ? ` (${author.born})` : ''}
              </span>
              {isAdmin && (
                <span className="author-actions">
                  <button
                    type="button"
                    className="small"
                    onClick={() => setEditing({ id: author.id, name: author.name })}
                    disabled={deletingId === author.id}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="danger small"
                    onClick={() => handleDelete(author)}
                    disabled={deletingId === author.id}
                  >
                    {deletingId === author.id ? '…' : 'Delete'}
                  </button>
                </span>
              )}
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
