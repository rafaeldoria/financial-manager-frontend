import { useEffect, useRef, useState } from 'react';
import { apiRequest, errorMessage, formFailure, isPageStatus } from '../api/client.js';
import { useGuardedAction } from '../api/hooks.js';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import SelectField from '../components/SelectField.jsx';
import { panel } from '../components/styles.js';
import TextField from '../components/TextField.jsx';
import { businessToday } from '../finance/format.js';

const fields = ['full_name', 'sex', 'birth_date', 'city', 'state'];

const toForm = (profile) => Object.fromEntries(fields.map((field) => [field, profile[field] ?? '']));

export default function ProfileForm({ profile, sessionContext, onSave, onAccessChange }) {
  const formRef = useRef(null);
  const [values, setValues] = useState(() => toForm(profile));
  const [pending, run] = useGuardedAction();
  const [feedback, setFeedback] = useState({});

  // Only what changed is sent. An emptied field is sent as null, which clears it.
  const changes = Object.fromEntries(
    fields
      .map((field) => [field, values[field].trim()])
      .filter(([field, value]) => value !== (profile[field] ?? ''))
      .map(([field, value]) => [field, value || null]),
  );
  const hasChanges = Object.keys(changes).length > 0;

  useEffect(() => {
    if (pending) return;
    if (feedback.errors) {
      formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
    } else if (feedback.success) {
      formRef.current?.elements.namedItem('full_name')?.focus();
    } else if (feedback.message && document.activeElement === document.body) {
      formRef.current?.querySelector('button[type=submit]')?.focus();
    }
  }, [feedback, pending]);

  function fieldProps(name) {
    return {
      name,
      value: values[name],
      onChange: (event) => setValues((current) => ({ ...current, [name]: event.target.value })),
      error: feedback.errors?.[name]?.[0],
    };
  }

  function submit(event) {
    event.preventDefault();
    if (!hasChanges) return;

    void run(async () => {
      setFeedback({});
      try {
        const result = await apiRequest('/api/profile', { method: 'PATCH', body: changes, sessionContext });

        if (result.ok) {
          onSave(result.data);
          setValues(toForm(result.data));
          setFeedback({ success: 'Profile saved.' });
        } else if (isPageStatus(result.status)) {
          onAccessChange(result);
        } else {
          setFeedback(formFailure(result));
        }
      } catch (error) {
        setFeedback({ message: errorMessage(error, 'We could not save your profile. Try again.') });
      }
    });
  }

  return (
    <section aria-labelledby="profile-form-title" className={`min-w-0 ${panel}`}>
      <h2 id="profile-form-title" className="text-section font-semibold">Profile details</h2>
      <p className="mb-4 text-sm text-muted">All fields are optional.</p>
      <form ref={formRef} onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending} className="grid min-w-0 gap-4">
          <TextField label="Full name" autoComplete="name" maxLength={255} {...fieldProps('full_name')} />
          <SelectField label="Sex" required={false} {...fieldProps('sex')}>
            <option value="">Not informed</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </SelectField>
          <TextField label="Birth date" type="date" autoComplete="bday" min="1900-01-01" max={businessToday()} {...fieldProps('birth_date')} />
          <TextField label="City" autoComplete="address-level2" maxLength={255} {...fieldProps('city')} />
          <TextField label="State" autoComplete="address-level1" maxLength={255} {...fieldProps('state')} />
          <div>
            <Button type="submit" disabled={!hasChanges} pendingLabel={pending ? 'Saving…' : undefined}>Save changes</Button>
          </div>
        </fieldset>
        <FormFeedback error={feedback.message} pending={pending ? 'Saving your profile.' : undefined} success={feedback.success} />
      </form>
    </section>
  );
}
