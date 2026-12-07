import { useEffect, useState } from 'react';
import { createBook, deleteBook, getStats, listBooks, replaceBook, updateBook } from '../api/books.js';
import { createAuthor, deleteAuthor, listAuthors } from '../api/authors.js';
import AuthorsPanel from '../components/AuthorsPanel.jsx';
import { INITIAL_FILTERS, PAGE_SIZE } from '../constants.js';
import Pagination from '../components/Pagination.jsx';
import BookForm from '../components/BookForm.jsx';
import BookList from '../components/BookList.jsx';
import Controls from '../components/Controls.jsx';
import StatsPanel from '../components/StatsPanel.jsx';
import UserBar from '../components/UserBar.jsx';

export default function BooksPage() {
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [books, setBooks] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState(null);
  const [authors, setAuthors] = useState([]);
  const [authorsError, setAuthorsError] = useState(null);
  // Incremented after each confirmed change to trigger a reload.
  const [refreshKey, setRefreshKey] = useState(0);
  const [authorsKey, setAuthorsKey] = useState(0);

  // The authors feed the select in the forms and the author filter.
  useEffect(() => {
    const controller = new AbortController();
    listAuthors({ signal: controller.signal })
      .then((data) => {
        setAuthors(data);
        setAuthorsError(null);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setAuthorsError(err.message);
      });
    return () => controller.abort();
  }, [authorsKey]);

  // Every change of a control asks the server for a new list.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    listBooks({ ...filters, page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then((data) => {
        // The page became empty (e.g. its last book was deleted): go back one page
        // instead of showing an empty page. The effect then runs again for that page.
        if (data.books.length === 0 && page > 1) {
          setPage((current) => Math.max(1, current - 1));
          return;
        }
        setBooks(data.books);
        setTotal(data.total);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        // A newer request replaced this one: ignore it, the newer one owns the state.
        if (err.name === 'AbortError') return;
        setError(err.message);
        setLoading(false);
      });

    // Cleanup runs before the next effect (and on unmount): cancel the old request
    // so its response can never overwrite a newer one.
    return () => controller.abort();
  }, [filters, page, refreshKey]);

  // Statistics are fetched on load and again after every successful change.
  useEffect(() => {
    const controller = new AbortController();
    getStats({ signal: controller.signal })
      .then((data) => {
        setStats(data);
        setStatsError(null);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setStatsError(err.message);
      });
    return () => controller.abort();
  }, [refreshKey]);

  // A new filter or sort starts again at page 1.
  function handleFiltersChange(next) {
    setFilters(next);
    setPage(1);
  }

  // Called after the server confirmed a change: reload the list and the stats.
  const refresh = () => setRefreshKey((key) => key + 1);

  // The form shows the server's error if this throws; the list only changes
  // after the server answered 201.
  async function handleCreate(book) {
    await createBook(book);
    refresh();
  }

  // Replace one book with the version the server sent back (new array, new list).
  const showUpdated = (updated) =>
    setBooks((current) => current.map((b) => (b.id === updated.id ? updated : b)));

  async function handleReplace(id, book) {
    const updated = await replaceBook(id, book); // PUT: the whole book
    showUpdated(updated);
    refresh(); // the change may affect the current filter/sort and the stats
  }

  async function handlePatch(id, changes) {
    const updated = await updateBook(id, changes); // PATCH: only the changed fields
    showUpdated(updated);
    refresh();
  }

  async function handleDelete(id) {
    await deleteBook(id); // 204, no body
    setBooks((current) => current.filter((b) => b.id !== id));
    refresh();
  }

  async function handleCreateAuthor(author) {
    await createAuthor(author); // throws on 400/409, the panel shows the message
    setAuthorsKey((key) => key + 1);
  }

  async function handleDeleteAuthor(id) {
    await deleteAuthor(id); // 409 when the author still has books
    setAuthorsKey((key) => key + 1);
    // A filter on a deleted author would match nothing: clear it.
    if (filters.author === id) handleFiltersChange({ ...filters, author: '' });
  }

  return (
    <main className="app">
      <UserBar />
      <header>
        <h1>Reading List</h1>
        <p className="subtitle">{loading ? 'Loading…' : `${total} book${total === 1 ? '' : 's'} found`}</p>
      </header>
      <div className="layout">
        <section className="books">
          {authorsError && (
            <p className="state state-error" role="alert">
              Could not load authors: {authorsError}
            </p>
          )}
          <BookForm authors={authors} onSubmit={handleCreate} />
          <Controls filters={filters} authors={authors} onChange={handleFiltersChange} />
          <BookList
            books={books}
            authors={authors}
            loading={loading}
            error={error}
            onPatch={handlePatch}
            onReplace={handleReplace}
            onDelete={handleDelete}
          />
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} disabled={loading} onChange={setPage} />
        </section>
        <div className="sidebar">
          <StatsPanel stats={stats} error={statsError} />
          <AuthorsPanel authors={authors} onCreate={handleCreateAuthor} onDelete={handleDeleteAuthor} />
        </div>
      </div>
    </main>
  );
}
