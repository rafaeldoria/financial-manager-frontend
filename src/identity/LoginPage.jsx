import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import PasswordField from '../components/PasswordField.jsx';
import TextField from '../components/TextField.jsx';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { financialNavigation } from '../layouts/financialNavigation.js';
import { getCurrentUser, logIn, watchSessionChanges } from './session.js';

const navigation = financialNavigation('/login');

export default function LoginPage() {
  const formRef = useRef(null);
  const signedInHere = useRef(false);
  const [user, setUser] = useState(undefined);
  const [sessionError, setSessionError] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState({});

  useEffect(() => watchSessionChanges(() => window.location.reload()), []);

  useEffect(() => {
    const controller = new AbortController();
    getCurrentUser(controller.signal).then(setUser).catch(() => {
      if (!controller.signal.aborted) setSessionError(true);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!pending && feedback.errors) {
      formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
    }
  }, [pending, feedback]);

  useEffect(() => {
    if (user && !user.email_verified) window.location.replace('/verify-email');
  }, [user]);

  useEffect(() => {
    if (user && signedInHere.current) document.getElementById('main-content')?.focus();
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

      signedInHere.current = true;
      window.location.assign(currentUser.email_verified ? '/dashboard' : '/verify-email');
    } catch {
      setFeedback({ message: 'We could not sign you in. Try again.' });
    } finally {
      setPending(false);
    }
  }

  if (user?.email_verified) {
    return (
      <AuthenticatedLayout title="Account" navigation={navigation}>
        <p className="wrap-anywhere text-muted">
          Signed in as <strong className="font-semibold text-ink">{user.email}</strong>
        </p>
      </AuthenticatedLayout>
    );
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
      <FormFeedback
        error={sessionError ? 'We could not check your session.' : feedback.message}
        pending={pending ? 'Signing you in.' : undefined}
      />
      {user === undefined && !sessionError && <p role="status" className="text-muted">Checking your session…</p>}
      {sessionError && <div className="mt-4"><Button onClick={() => window.location.reload()}>Try again</Button></div>}
    </PublicLayout>
  );
}
