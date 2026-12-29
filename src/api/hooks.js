import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { apiRequest, errorMessage, formFailure, isPageStatus } from './client.js';
import { watchSessionChanges } from '../identity/session.js';

/**
 * Loads a protected page. `load(signal)` resolves to `{ status: 'ready', ... }` or a failed view such as
 * `{ status: 'signed-out' }`. A new load, an unmount, or a sign-in from another tab aborts the previous one,
 * so an old response can never replace a newer view.
 */
export function useProtectedPage(load, deps) {
  const [view, setView] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const loadPage = useEffectEvent(load);
  // A new load starts whenever one of the values `load` reads changes, or on retry.
  const key = JSON.stringify(deps);

  useEffect(() => {
    const controller = new AbortController();
    const stopWatching = watchSessionChanges(() => {
      controller.abort();
      setView({ status: 'session-changed' });
    });

    loadPage(controller.signal).then((result) => {
      if (!controller.signal.aborted) setView(result);
    }).catch((error) => {
      if (controller.signal.aborted) return;
      setView(error?.kind === 'session-changed' ? { status: 'session-changed' } : { status: 'error', message: errorMessage(error) });
    });

    return () => {
      controller.abort();
      stopWatching();
    };
  }, [key, attempt]);

  const retry = useCallback(() => {
    setView({ status: 'loading' });
    setAttempt((value) => value + 1);
  }, []);

  return [view, setView, retry];
}

/** Runs one async action at a time. A second call while the first is pending is ignored. */
export function useGuardedAction() {
  const running = useRef(false);
  const [pending, setPending] = useState(false);

  async function run(action) {
    if (running.current) return undefined;

    running.current = true;
    setPending(true);
    try {
      return await action();
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return [pending, run];
}

// `randomUUID` exists only in secure contexts (HTTPS or localhost); `getRandomValues` works everywhere.
function newUuid() {
  if (crypto.randomUUID) return crypto.randomUUID();

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * The idempotency key of one creation. Keep it across retries so the server can recognize a replay;
 * call `reset` when the server says the key belongs to different details.
 */
export function useSubmissionId() {
  const key = useRef(null);

  return {
    current: () => (key.current ??= newUuid()),
    reset: () => { key.current = null; },
  };
}

/**
 * A financial write that may need the user's confirmation of negative balances.
 * `submit({ path, method, body, idempotent })` sends it. `onSuccess` returns `false` when the page stays (the form unlocks). `onRefused` hears of the other refusals that stay on the page, and `reset` forgets their messages but keeps the key. A `negative_balance` refusal opens `confirmation`; `confirm()` resends
 * the same request with `confirmed_balances`, and the server checks the balances again. Nothing is resent
 * automatically. A request marked `idempotent` is a creation: it carries one `submission_id` across every resend.
 */
export function useWrite({ sessionContext, onAccessChange, onSuccess, onRefused, failureText }) {
  const [pending, run] = useGuardedAction();
  const submission = useSubmissionId();
  const [feedback, setFeedback] = useState({});
  const [confirmation, setConfirmation] = useState(null);
  const [navigating, setNavigating] = useState(false);

  function send(request, confirmedBalances) {
    return run(async () => {
      setFeedback({});
      try {
        const body = {
          ...request.body,
          ...(request.idempotent ? { submission_id: submission.current() } : {}),
          ...(confirmedBalances ? { confirmed_balances: confirmedBalances } : {}),
        };
        const result = await apiRequest(request.path, { method: request.method, body, sessionContext, saves: request.saves });

        if (result.ok) {
          // A success that leaves the page keeps the form locked until the navigation happens.
          if (onSuccess(result, request) !== false) setNavigating(true);
        } else if (result.code === 'negative_balance') {
          setConfirmation({ request, balances: result.balances });
        } else {
          setConfirmation(null);
          if (isPageStatus(result.status)) {
            onAccessChange(result);
          } else {
            const failure = formFailure(result);
            if (result.errors?.submission_id) {
              failure.message = result.errors.submission_id[0];
              submission.reset();
            }
            setFeedback(failure);
            onRefused?.(result);
          }
        }
      } catch (error) {
        setConfirmation(null);
        setFeedback({ message: errorMessage(error, failureText) });
      }
    });
  }

  return {
    pending: pending || navigating,
    feedback,
    confirmation,
    submit: (request) => send(request),
    confirm: () => send(confirmation.request, confirmation.balances),
    cancel: () => setConfirmation(null),
    reset: () => { setFeedback({}); setConfirmation(null); },
  };
}

/** Moves focus to the first invalid field once a failed submission settles. */
export function useFocusInvalidField(formRef, errors, pending) {
  useEffect(() => {
    if (!pending && errors) formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
  }, [errors, pending, formRef]);
}
