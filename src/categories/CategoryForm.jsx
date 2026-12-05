import { useEffect, useId, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import TextField from '../components/TextField.jsx';
import { saveCategory } from './categoriesApi.js';

export default function CategoryForm({ category, sessionContext, onSave, onAccessChange }) {
  const formRef = useRef(null);
  const typeId = useId();
  const [name, setName] = useState(category?.name ?? '');
  const [type, setType] = useState('');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState({});
  const typeError = feedback.errors?.type?.[0];

  useEffect(() => {
    if (pending) return;
    if (feedback.errors) {
      formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
    } else if (feedback.success) {
      formRef.current?.elements.namedItem('name')?.focus();
    } else if (feedback.message && document.activeElement === document.body) {
      formRef.current?.querySelector('button[type=submit]')?.focus();
    }
  }, [feedback, pending]);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setFeedback({});
    try {
      const fields = category ? { name } : { name, type };
      const result = await saveCategory(fields, category?.id, sessionContext);
      if (result.status) {
        onAccessChange(result.status);
      } else if (result.category) {
        onSave(result.category);
        setName(category ? result.category.name : '');
        setType('');
        setFeedback({ success: category ? 'Category renamed.' : 'Category created.' });
      } else {
        setFeedback(result);
      }
    } catch {
      setFeedback({ message: category ? 'We could not rename the category. Try again.' : 'We could not create the category. Try again.' });
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="category-form-title" className="min-w-0 self-start rounded-panel border border-divider bg-surface p-4 sm:p-6">
      <h2 id="category-form-title" className="mb-4 text-section font-semibold">{category ? 'Category details' : 'Create a category'}</h2>
      <form ref={formRef} onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending} className="grid min-w-0 gap-4">
          <TextField
            label="Category name"
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={255}
            error={feedback.errors?.name?.[0]}
          />
          {!category && (
            <div className="grid gap-2">
              <label htmlFor={typeId} className="text-sm font-semibold">Type</label>
              <select
                id={typeId}
                name="type"
                value={type}
                onChange={(event) => setType(event.target.value)}
                required
                aria-invalid={typeError ? true : undefined}
                aria-describedby={typeError ? `${typeId}-error` : undefined}
                className="min-h-11 w-full rounded-control border border-control bg-surface px-3 py-2 aria-invalid:border-danger disabled:bg-canvas"
              >
                <option value="" disabled>Select a type</option>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </select>
              {typeError && <p id={`${typeId}-error`} className="text-sm font-medium text-danger">{typeError}</p>}
            </div>
          )}
          <div>
            <Button type="submit" pendingLabel={pending ? (category ? 'Saving…' : 'Creating…') : undefined}>
              {category ? 'Save changes' : 'Create category'}
            </Button>
          </div>
        </fieldset>
        <FormFeedback error={feedback.message} pending={pending ? (category ? 'Renaming category…' : 'Creating category…') : undefined} success={feedback.success} />
      </form>
    </section>
  );
}
