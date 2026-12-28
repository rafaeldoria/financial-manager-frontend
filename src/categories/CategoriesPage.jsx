import { useRef, useState } from 'react';
import { apiRequest, errorMessage, isAccessStatus, loadOne, rateLimitMessage } from '../api/client.js';
import { useGuardedAction, useProtectedPage } from '../api/hooks.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import ProtectedPage from '../components/ProtectedPage.jsx';
import { link, panel } from '../components/styles.js';
import { compareText } from '../finance/categories.js';
import { financialNavigation } from '../layouts/financialNavigation.js';
import CategoryForm from './CategoryForm.jsx';

const navigation = financialNavigation('/categories');

const columns = [
  { key: 'name', label: 'Name', width: 'w-[42%] pe-2' },
  { key: 'type', label: 'Type', width: 'w-[27%] pe-2' },
  { key: 'origin', label: 'Origin' },
];

const sortIcons = {
  none: 'm8 9 4-4 4 4M8 15l4 4 4-4',
  ascending: 'm7 14 5-5 5 5',
  descending: 'm7 10 5 5 5-5',
};

/** Without a chosen column the list keeps the order it was given. Ties are always by name, ascending. */
function sortCategories(categories, sort) {
  if (!sort) return categories;
  const direction = sort.direction === 'ascending' ? 1 : -1;
  return [...categories].sort((a, b) => direction * compareText(a[sort.key], b[sort.key]) || compareText(a.name, b.name));
}

function SortableHeader({ column: { key, label, width = '' }, sort, onSort }) {
  const direction = sort?.key === key ? sort.direction : undefined;
  return (
    <th scope="col" aria-sort={direction} className={`${width} text-start font-medium`}>
      <button type="button" className="inline-flex min-h-11 items-center gap-1" onClick={() => onSort(key)}>
        {label}
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d={sortIcons[direction ?? 'none']} />
        </svg>
      </button>
    </th>
  );
}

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
  const [sort, setSort] = useState(null);

  function toggleSort(key) {
    setSort((current) => ({ key, direction: current?.key === key && current.direction === 'ascending' ? 'descending' : 'ascending' }));
  }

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
      } catch (error) {
        setError(errorMessage(error, 'We could not delete the category. Try again.'));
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
              {columns.map((column) => <SortableHeader key={column.key} column={column} sort={sort} onSort={toggleSort} />)}
            </tr>
          </thead>
          <tbody>
            {sortCategories(categories, sort).map(({ id, name, type, origin }) => (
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
