import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import TextField from '../components/TextField.jsx';
import { createAccount } from './accountsApi.js';

function toApiAmount(value) {
  const amount = value.trim();
  const parts = /^(-?)([0-9]+)(?:[,.]([0-9]{1,2}))?$/.exec(amount);
  if (!parts) return amount;

  const [, sign, whole, fraction = ''] = parts;
  return `${sign}${whole.replace(/^0+(?=[0-9])/, '')}.${fraction.padEnd(2, '0')}`;
}

export default function AccountForm({ onCreate, onAccessChange }) {
  const formRef = useRef(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState({});

  useEffect(() => {
    if (pending) return;

    if (feedback.errors) {
      formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
    } else if (feedback.success) {
      formRef.current?.elements.namedItem('name')?.focus();
    }
  }, [pending, feedback]);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setFeedback({});

    try {
      const result = await createAccount({
        name: data.get('name'),
        opening_balance: toApiAmount(data.get('opening_balance')),
      });

      if (result.status) {
        onAccessChange(result.status);
      } else if (result.account) {
        onCreate(result.account);
        form.reset();
        setFeedback({ success: 'Account created.' });
      } else {
        setFeedback(result);
      }
    } catch {
      setFeedback({ message: 'We could not create the account. Try again.' });
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="create-account-title" className="min-w-0 self-start rounded-panel border border-divider bg-surface p-4 sm:p-6">
      <h2 id="create-account-title" className="mb-4 text-section font-semibold">Create an account</h2>
      <form ref={formRef} onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending} className="grid min-w-0 gap-4">
          <TextField
            label="Account name"
            name="name"
            required
            maxLength={255}
            error={feedback.errors?.name?.[0]}
          />
          <TextField
            label="Opening balance (BRL)"
            name="opening_balance"
            inputMode="decimal"
            hint="For example, 1234,56. Enter 0 for a zero balance."
            required
            error={feedback.errors?.opening_balance?.[0]}
          />
          <div>
            <Button type="submit" pendingLabel={pending ? 'Creating…' : undefined}>Create account</Button>
          </div>
        </fieldset>
        <FormFeedback error={feedback.message} pending={pending ? 'Creating your account.' : undefined} success={feedback.success} />
      </form>
    </section>
  );
}
