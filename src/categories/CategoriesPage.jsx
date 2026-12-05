import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import SessionChangedFeedback from '../identity/SessionChangedFeedback.jsx';
import { watchSessionChanges } from '../identity/session.js';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { financialNavigation } from '../layouts/financialNavigation.js';
import CategoryForm from './CategoryForm.jsx';
import { deleteCategory, loadCategories } from './categoriesApi.js';

const navigation = financialNavigation('/categories');
const linkStyle = 'font-semibold text-accent underline underline-offset-4';

function CategoryList({ categories, sessionContext, onDelete, onAccessChange }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const headingRef = useRef(null);
  const [target, setTarget] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function openDeleteDialog(category) {
    // Commit the description before moving focus inside the dialog.
    flushSync(() => {
      setTarget(category);
      setError('');
      setSuccess('');
    });
    dialogRef.current.showModal();
    cancelRef.current.focus();
  }

  async function confirmDeletion(event) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError('');
    try {
      const result = await deleteCategory(target.id, sessionContext);
      if (!dialogRef.current) return;
      if (result.status) {
        dialogRef.current.close();
        onAccessChange(result.status);
      } else if (result.deleted) {
        dialogRef.current.close();
        headingRef.current.focus();
        onDelete(target.id);
        setSuccess('Category deleted.');
      } else {
        setError(result.message);
      }
    } catch {
      setError('We could not delete the category. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="category-list-title" className="min-w-0 self-start rounded-panel border border-divider bg-surface p-4 sm:p-6">
      <h2 ref={headingRef} tabIndex={-1} id="category-list-title" className="mb-4 text-section font-semibold">Category list</h2>
      {categories.length === 0 ? (
        <p className="text-muted">No categories are available. Use the form to create one.</p>
      ) : (
        <table aria-labelledby="category-list-title" className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-divider text-muted">
              <th scope="col" className="w-[42%] py-2 pe-2 text-start font-medium">Name</th>
              <th scope="col" className="w-[27%] py-2 pe-2 text-start font-medium">Type</th>
              <th scope="col" className="py-2 text-start font-medium">Origin</th>
            </tr>
          </thead>
          <tbody>
            {categories.map(({ id, name, type, origin }) => (
              <tr key={id} className="border-b border-divider last:border-0">
                <th scope="row" className="wrap-anywhere py-3 pe-2 text-start font-medium">
                  {name}
                  {origin === 'custom' && (
                    <div className="flex flex-wrap items-center gap-x-3">
                      <a className={`${linkStyle} inline-flex min-h-11 items-center`} aria-label={`Edit ${name}`} href={`/categories/${id}/edit`}>Edit</a>
                      <button
                        type="button"
                        className="min-h-11 font-semibold text-danger underline underline-offset-4"
                        aria-label={`Delete ${name}`}
                        onClick={() => openDeleteDialog({ id, name })}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </th>
                <td className="py-3 pe-2 capitalize text-muted">{type}</td>
                <td className="wrap-anywhere py-3 capitalize text-muted">{origin}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <FormFeedback success={success} />
      <dialog
        ref={dialogRef}
        aria-labelledby="delete-category-title"
        aria-describedby="delete-category-description"
        onCancel={(event) => { if (pending) event.preventDefault(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-panel border border-divider bg-surface p-4 text-ink shadow-xl backdrop:bg-scrim/40 sm:p-6"
      >
        <h2 id="delete-category-title" className="text-section font-semibold">Delete category?</h2>
        <p id="delete-category-description" className="mt-3 wrap-anywhere text-muted">
          <strong className="text-ink">{target?.name}</strong> will be permanently deleted.
        </p>
        <form onSubmit={confirmDeletion} aria-busy={pending}>
          <FormFeedback error={error} pending={pending ? 'Deleting category…' : undefined} />
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <Button ref={cancelRef} variant="secondary" disabled={pending} onClick={() => dialogRef.current.close()}>Cancel</Button>
            <Button type="submit" variant="danger" aria-disabled={pending}>Delete category</Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

export default function CategoriesPage({ categoryId }) {
  const [view, setView] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const stopWatching = watchSessionChanges(() => {
      controller.abort();
      setView({ status: 'session-changed' });
    });

    loadCategories(categoryId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setView(result);
    }).catch(() => {
      if (!controller.signal.aborted) setView({ status: 'error' });
    });
    return () => {
      controller.abort();
      stopWatching();
    };
  }, [categoryId, attempt]);

  function retry() {
    setView({ status: 'loading' });
    setAttempt((previous) => previous + 1);
  }

  if (view.status === 'signed-out') {
    return (
      <PublicLayout title="Categories">
        <p className="text-muted">Sign in to manage your categories.</p>
        <a className="mt-4 inline-block font-semibold text-accent underline" href="/login">Sign in</a>
      </PublicLayout>
    );
  }

  const backLink = categoryId && <a className={linkStyle} href="/categories">Back to categories</a>;

  return (
    <AuthenticatedLayout title={categoryId ? 'Edit category' : 'Categories'} navigation={navigation} action={backLink}>
      {view.status === 'loading' && <p role="status" className="text-muted">{categoryId ? 'Loading category…' : 'Loading categories…'}</p>}
      {view.status === 'error' && (
        <>
          <FormFeedback error={categoryId ? 'We could not load this category.' : 'We could not load your categories.'} />
          <div className="mt-4"><Button variant="secondary" onClick={retry}>Try again</Button></div>
        </>
      )}
      {view.status === 'unverified' && <p role="status" className="text-muted">A verified email address is required to manage categories.</p>}
      {view.status === 'session-changed' && <SessionChangedFeedback />}
      {view.status === 'not-found' && <FormFeedback error="This category could not be found." />}
      {view.status === 'ready' && categoryId && (
        <div className="max-w-md">
          <CategoryForm
            category={view.data}
            sessionContext={view.sessionContext}
            onSave={(category) => setView((current) => current.status === 'ready' ? { ...current, data: category } : current)}
            onAccessChange={(status) => setView({ status })}
          />
        </div>
      )}
      {view.status === 'ready' && !categoryId && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:gap-6">
          <CategoryForm
            sessionContext={view.sessionContext}
            onSave={(category) => setView((current) => current.status === 'ready' ? { ...current, data: [category, ...current.data] } : current)}
            onAccessChange={(status) => setView({ status })}
          />
          <CategoryList
            categories={view.data}
            sessionContext={view.sessionContext}
            onDelete={(id) => setView((current) => current.status === 'ready' ? { ...current, data: current.data.filter((category) => category.id !== id) } : current)}
            onAccessChange={(status) => setView({ status })}
          />
        </div>
      )}
    </AuthenticatedLayout>
  );
}
