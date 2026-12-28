import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api/client.js';

const suggested = 'Suggested from the card settings. You can change it.';
const unavailable = 'We could not suggest the due date. Enter it yourself.';

/**
 * The linked fields of an expense form: account, payment method, purchase date, and due date (the expected date).
 * Changing one of the first three on a credit card expense asks the server for the due date of that card, unless
 * the user has typed one. An untyped due date is always the suggestion for the current choices or else the stored
 * date, so a failed or outdated suggestion never stays. The request never blocks saving.
 */
export function useExpensePayment({ entry, accounts, sessionContext }) {
  const [accountId, setAccountId] = useState(entry?.account_id ?? '');
  const [method, setMethod] = useState(entry?.payment_method ?? '');
  const [purchaseDate, setPurchaseDate] = useState(entry?.purchase_date ?? '');
  const [dueDate, setDueDate] = useState(entry?.expected_date ?? '');
  const [note, setNote] = useState('');
  const typed = useRef(false);
  const request = useRef(null);

  // Credit card is offered for an account with a card, and stays listed for an expense that already uses it.
  const offers = (account) => Boolean(accounts[account]?.has_credit_card) || entry?.payment_method === 'credit_card';

  function cancel() {
    request.current?.abort();
    request.current = null;
  }

  useEffect(() => cancel, []);

  function suggest(account, value, purchased) {
    cancel();
    setNote('');
    if (typed.current) return;

    // The suggestion for the previous choices goes, whether or not another one follows.
    setDueDate(entry?.expected_date ?? '');
    // The year is incomplete while it is being typed, and the server accepts none before 1000.
    if (value !== 'credit_card' || !accounts[account]?.has_credit_card || !(purchased >= '1000-01-01')) return;

    const controller = new AbortController();
    request.current = controller;
    apiRequest(`/api/accounts/${account}/card-due-date?purchase_date=${encodeURIComponent(purchased)}`, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok && result.sessionContext === sessionContext) {
          setDueDate(result.data.due_date);
          setNote(suggested);
        } else {
          setNote(unavailable);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setNote(unavailable);
      });
  }

  return {
    method,
    offersCard: offers(accountId),
    purchaseDate,
    dueDate,
    note,
    changeAccount(value) {
      // An account without a card drops the card choice for good: returning to the first one selects nothing.
      const kept = method === 'credit_card' && !offers(value) ? '' : method;
      setAccountId(value);
      setMethod(kept);
      suggest(value, kept, purchaseDate);
    },
    changeMethod(value) {
      setMethod(value);
      suggest(accountId, value, purchaseDate);
    },
    changePurchaseDate(value) {
      setPurchaseDate(value);
      suggest(accountId, method, value);
    },
    typeDueDate(value) {
      typed.current = true;
      cancel();
      setNote('');
      setDueDate(value);
    },
    /** Call it when saving, so that no late answer changes what was sent. */
    cancel,
  };
}
