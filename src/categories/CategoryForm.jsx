import { useEffect, useRef, useState } from 'react';
import { apiRequest, errorMessage, formFailure, isPageStatus } from '../api/client.js';
import { useGuardedAction } from '../api/hooks.js';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import SelectField from '../components/SelectField.jsx';
import { panel } from '../components/styles.js';
import TextField from '../components/TextField.jsx';

export default function CategoryForm({ category, sessionContext, onSave, onAccessChange }) {
  const formRef = useRef(null);
  const [name, setName] = useState(category?.name ?? '');
  const [type, setType] = useState('');
  const [pending, run] = useGuardedAction();
  const [feedback, setFeedback] = useState({});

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

  function submit(event) {
    event.preventDefault();
    void run(async () => {
      setFeedback({});
      try {
        const path = category ? `/api/categories/${category.id}` : '/api/categories';
        const result = await apiRequest(path, { method: category ? 'PATCH' : 'POST', body: category ? { name } : { name, type }, sessionContext });
        if (result.ok) {
          onSave(result.data);
          setName(category ? result.data.name : '');
          setType('');
          setFeedback({ success: category ? 'Category renamed.' : 'Category created.' });
        } else if (isPageStatus(result.status)) {
          onAccessChange(result);
        } else {
          setFeedback(formFailure(result));
        }
      } catch (error) {
        setFeedback({ message: errorMessage(error, category ? 'We could not rename the category. Try again.' : 'We could not create the category. Try again.') });
      }
    });
  }

  return (
    <section aria-labelledby="category-form-title" className={`min-w-0 self-start ${panel}`}>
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
            <SelectField label="Type" name="type" value={type} onChange={(event) => setType(event.target.value)} error={feedback.errors?.type?.[0]}>
              <option value="" disabled>Select a type</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </SelectField>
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
