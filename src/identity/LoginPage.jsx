import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import PasswordField from '../components/PasswordField.jsx';
import TextField from '../components/TextField.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import SessionCheckFailure from './SessionCheckFailure.jsx';
import { getCurrentUser, logIn, watchSessionChanges } from './session.js';
import { useSessionCheck } from './useSessionCheck.js';

export default function LoginPage() {
  const formRef = useRef(null);
  const { user, failure } = useSessionCheck();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState({});

  useEffect(() => watchSessionChanges(() => window.location.reload()), []);

  useEffect(() => {
    if (!pending && feedback.errors) {
      formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
    }
  }, [pending, feedback]);

  // A visitor who is already signed in has nothing to do here.
  useEffect(() => {
    if (user) window.location.replace(user.email_verified ? '/account' : '/verify-email');
  }, [user]);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;

    const data = new FormData(event.currentTarget);
    setPending(true);
    setFeedback({});

    try {
      const result = await logIn({ email: data.get('email'), password: data.get('password') });
      if (result.message) {
        setFeedback(result);
        return;
      }

      const currentUser = await getCurrentUser();
      if (!currentUser) throw new Error('Login did not establish a session');

      window.location.assign(currentUser.email_verified ? '/dashboard' : '/verify-email');
    } catch {
      setFeedback({ message: 'We could not sign you in. Try again.' });
    } finally {
      setPending(false);
    }
  }

  const footer = (
    <p className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2 text-center">
      <a className="font-semibold text-accent underline" href="/forgot-password">Forgot password?</a>
      <a className="font-semibold text-accent underline" href="/register">Create an account</a>
    </p>
  );

  return (
    <PublicLayout title="Sign in" footer={footer}>
      {user === null && (
        <form ref={formRef} onSubmit={submit} aria-busy={pending}>
          <fieldset disabled={pending} className="grid min-w-0 gap-4">
            <TextField
              label="Email address"
              name="email"
              type="email"
              autoComplete="username"
              required
              error={feedback.errors?.email?.[0]}
            />
            <PasswordField
              label="Password"
              name="password"
              autoComplete="current-password"
              required
              error={feedback.errors?.password?.[0]}
            />
            <Button type="submit" pendingLabel={pending ? 'Signing in…' : undefined}>Sign in</Button>
          </fieldset>
        </form>
      )}
      <FormFeedback error={feedback.message} pending={pending ? 'Signing you in.' : undefined} />
      {user === undefined && !failure && <p role="status" className="text-muted">Checking your session…</p>}
      {user && <p role="status" className="text-muted">Opening your account…</p>}
      {failure && <SessionCheckFailure failure={failure} />}
    </PublicLayout>
  );
}
