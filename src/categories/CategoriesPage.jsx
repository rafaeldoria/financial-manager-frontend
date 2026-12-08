import { useRef, useState } from 'react';
import { apiRequest, isAccessStatus, loadOne, rateLimitMessage } from '../api/client.js';
import { useGuardedAction, useProtectedPage } from '../api/hooks.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import ProtectedPage from '../components/ProtectedPage.jsx';
import { link, panel } from '../components/styles.js';
import { financialNavigation } from '../layouts/financialNavigation.js';
import CategoryForm from './CategoryForm.jsx';

const navigation = financialNavigation('/categories');

function failureMessage(result) {
  if (result.status === 'rate-limited') return rateLimitMessage(result);
  if (result.status === 'not-found') return 'This category is no longer available. Return to the list and refresh it.';
  return result.errors?.category?.[0] ?? 'Deletion requires confirmation. Cancel and try again.';
}

function CategoryList({ categories, sessionContext, onDelete, onAccessChange }) {
  const headingRef = useRef(null);
  const [target, setTarget] = useState(null);
  const [pending, run] = useGuardedAction();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function ask(next) {
    setError('');
    setSuccess('');
    setTarget(next);
  }

  function confirmDeletion() {
    void run(async () => {
      setError('');
      try {
        const result = await apiRequest(`/api/categories/${target.id}`, { method: 'DELETE', body: { confirmed: true }, sessionContext });
        if (!result.ok && isAccessStatus(result.status)) {
          setTarget(null);
          onAccessChange(result);
        } else if (result.ok) {
          setTarget(null);
          requestAnimationFrame(() => headingRef.current?.focus());
          onDelete(target.id);
          setSuccess('Category deleted.');
        } else {
          setError(failureMessage(result));
        }
      } catch {
        setError('We could not delete the category. Try again.');
      }
    });
  }

  return (
    <section aria-labelledby="category-list-title" className={`min-w-0 self-start ${panel}`}>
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
                      <a className={link} aria-label={`Edit ${name}`} href={`/categories/${id}/edit`}>Edit</a>
                      <button
                        type="button"
                        className="min-h-11 font-semibold text-danger underline underline-offset-4"
                        aria-label={`Delete ${name}`}
                        onClick={() => ask({ id, name })}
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
      <ConfirmDialog open={Boolean(target)} title="Delete category?" variant="danger" confirmLabel="Delete category"
        pending={pending} pendingLabel="Deleting category…" error={error} onCancel={() => setTarget(null)} onConfirm={confirmDeletion}>
        <strong className="text-ink">{target?.name}</strong> will be permanently deleted.
      </ConfirmDialog>
    </section>
  );
}

export default function CategoriesPage({ categoryId }) {
  const [view, setView, retry] = useProtectedPage((signal) => loadOne(categoryId ? `/api/categories/${categoryId}` : '/api/categories', signal), [categoryId]);
  const update = (change) => setView((current) => (current.status === 'ready' ? { ...current, data: change(current.data) } : current));
  const blocked = ({ status, retryAfter }) => setView({ status, retryAfter });

  return (
    <ProtectedPage
      view={view}
      onRetry={retry}
      title={categoryId ? 'Edit category' : 'Categories'}
      subject={categoryId ? 'this category' : 'your categories'}
      notFound="This category could not be found."
      navigation={navigation}
      action={categoryId && <a className={link} href="/categories">Back to categories</a>}
    >
      {categoryId ? (
        <div className="max-w-md">
          <CategoryForm category={view.data} sessionContext={view.sessionContext} onSave={(category) => update(() => category)} onAccessChange={blocked} />
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:gap-6">
          <CategoryForm sessionContext={view.sessionContext} onSave={(category) => update((categories) => [category, ...categories])} onAccessChange={blocked} />
          <CategoryList
            categories={view.data}
            sessionContext={view.sessionContext}
            onDelete={(id) => update((categories) => categories.filter((category) => category.id !== id))}
            onAccessChange={blocked}
          />
        </div>
      )}
    </ProtectedPage>
  );
}
