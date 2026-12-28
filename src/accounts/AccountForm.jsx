import { useEffect, useRef, useState } from 'react';
import { apiRequest, errorMessage, formFailure, isPageStatus } from '../api/client.js';
import { useGuardedAction } from '../api/hooks.js';
import Button from '../components/Button.jsx';
import CheckboxField from '../components/CheckboxField.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import { panel } from '../components/styles.js';
import TextField from '../components/TextField.jsx';
import { toApiAmount } from '../finance/amount.js';

const toDay = (value) => (value === '' ? null : Number(value));

export default function AccountForm({ account, sessionContext, onSave, onAccessChange }) {
  const formRef = useRef(null);
  const focusAfterSubmit = useRef(false);
  const [name, setName] = useState(account?.name ?? '');
  const [openingBalance, setOpeningBalance] = useState(account?.opening_balance.replace('.', ',') ?? '');
  const [hasCard, setHasCard] = useState(account?.has_credit_card ?? false);
  const [dueDay, setDueDay] = useState(String(account?.card_due_day ?? ''));
  const [bestPurchaseDay, setBestPurchaseDay] = useState(String(account?.card_best_purchase_day ?? ''));
  const [pending, run] = useGuardedAction();
  const [feedback, setFeedback] = useState({});

  const amount = toApiAmount(openingBalance);
  const openingBalanceEditable = account?.opening_balance_editable !== false;
  const accountName = name.trim();

  // An edit sends only what changed. Days are sent only while the card is on, so turning it off keeps them.
  const fields = {};
  if (!account || accountName !== account.name) fields.name = accountName;
  if (!account || (openingBalanceEditable && amount !== account.opening_balance)) fields.opening_balance = amount;
  if (hasCard !== (account?.has_credit_card ?? false)) fields.has_credit_card = hasCard;
  if (hasCard) {
    if (toDay(dueDay) !== (account?.card_due_day ?? null)) fields.card_due_day = toDay(dueDay);
    if (toDay(bestPurchaseDay) !== (account?.card_best_purchase_day ?? null)) fields.card_best_purchase_day = toDay(bestPurchaseDay);
  }
  const hasChanges = Object.keys(fields).length > 0;

  useEffect(() => {
    if (pending || !focusAfterSubmit.current) return;

    focusAfterSubmit.current = false;
    if (feedback.errors) {
      formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
    } else if (feedback.success) {
      formRef.current?.elements.namedItem('name')?.focus();
    }
  }, [pending, feedback]);

  function clearErrors(...names) {
    setFeedback((current) => {
      if (!names.some((field) => current.errors?.[field])) return current;

      const errors = { ...current.errors };
      names.forEach((field) => delete errors[field]);
      return Object.keys(errors).length ? { ...current, errors } : {};
    });
  }

  function changeField(event) {
    const { name: field, value } = event.target;
    const setters = { name: setName, opening_balance: setOpeningBalance, card_due_day: setDueDay, card_best_purchase_day: setBestPurchaseDay };
    setters[field](value);
    clearErrors(field);
  }

  function changeCard(event) {
    setHasCard(event.target.checked);
    // The day fields leave with the card, so their errors cannot stay behind.
    clearErrors('has_credit_card', 'card_due_day', 'card_best_purchase_day');
  }

  function submit(event) {
    event.preventDefault();
    if (!hasChanges) return;

    void run(async () => {
      setFeedback({});
      try {
        const path = account ? `/api/accounts/${account.id}` : '/api/accounts';
        const result = await apiRequest(path, { method: account ? 'PATCH' : 'POST', body: fields, sessionContext });
        focusAfterSubmit.current = result.ok || result.status === 'invalid';

        if (result.ok) {
          onSave(result.data);
          setName(account ? result.data.name : '');
          setOpeningBalance(account ? result.data.opening_balance.replace('.', ',') : '');
          setHasCard(account ? result.data.has_credit_card : false);
          setDueDay(account ? String(result.data.card_due_day ?? '') : '');
          setBestPurchaseDay(account ? String(result.data.card_best_purchase_day ?? '') : '');
          setFeedback({ success: account ? 'Account updated.' : 'Account created.' });
        } else if (isPageStatus(result.status)) {
          onAccessChange(result);
        } else {
          setFeedback(formFailure(result));
        }
      } catch (error) {
        setFeedback({ message: errorMessage(error, account ? 'We could not save your changes. Try again.' : 'We could not create the account. Try again.') });
      }
    });
  }

  return (
    <section aria-labelledby="account-form-title" className={`min-w-0 self-start ${panel}`}>
      <h2 id="account-form-title" className="mb-4 text-section font-semibold">{account ? 'Account details' : 'Create an account'}</h2>
      <form ref={formRef} onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending} className="grid min-w-0 gap-4">
          <TextField
            label="Account name"
            name="name"
            value={name}
            onChange={changeField}
            required
            maxLength={255}
            error={feedback.errors?.name?.[0]}
          />
          <TextField
            label="Opening balance (BRL)"
            name="opening_balance"
            value={openingBalance}
            onChange={changeField}
            inputMode="decimal"
            hint={openingBalanceEditable ? 'For example, 1234,56. Enter 0 for a zero balance.' : 'Financial entries are linked to this account.'}
            readOnly={!openingBalanceEditable}
            required
            error={feedback.errors?.opening_balance?.[0]}
          />
          <CheckboxField label="This account has a credit card" name="has_credit_card" checked={hasCard} onChange={changeCard} />
          {hasCard && (
            <>
              <TextField
                label="Due day"
                name="card_due_day"
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                value={dueDay}
                onChange={changeField}
                required
                hint="1 to 31. In a shorter month, a later day means its last day."
                error={feedback.errors?.card_due_day?.[0]}
              />
              <TextField
                label="Best purchase day"
                name="card_best_purchase_day"
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                value={bestPurchaseDay}
                onChange={changeField}
                required
                hint="1 to 31. Purchases from this day go to the next statement."
                error={feedback.errors?.card_best_purchase_day?.[0]}
              />
            </>
          )}
          <div>
            <Button type="submit" disabled={!hasChanges} pendingLabel={pending ? (account ? 'Saving…' : 'Creating…') : undefined}>
              {account ? 'Save changes' : 'Create account'}
            </Button>
          </div>
        </fieldset>
        <FormFeedback
          error={feedback.message}
          pending={pending ? (account ? 'Saving your changes.' : 'Creating your account.') : undefined}
          success={feedback.success}
        />
      </form>
    </section>
  );
}
