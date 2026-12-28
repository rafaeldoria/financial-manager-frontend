import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import PasswordField from '../components/PasswordField.jsx';
import TextField from '../components/TextField.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { resetPassword } from './emailFlows.js';

export default function ResetPasswordPage({ token }) {
  const formRef = useRef(null);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!pending && (errors.email || errors.password)) {
      formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
    }
  }, [errors, pending]);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;

    const data = new FormData(event.currentTarget);
    setPending(true);
    setFailure('');
    setErrors({});

    try {
      const result = await resetPassword({ token, email: data.get('email'), password: data.get('password') });
      if (result.message) {
        setErrors(result.errors ?? {});
        setFailure(result.message);
      } else {
        setDone(true);
      }
    } catch {
      setFailure('We could not change your password. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <PublicLayout
      title="Choose a new password"
      footer={<p className="mt-4 text-center"><a className="font-semibold text-accent underline" href={done ? '/login' : '/forgot-password'}>{done ? 'Sign in' : 'Request a new link'}</a></p>}
    >
      {!done && (
        <form ref={formRef} onSubmit={submit} aria-busy={pending}>
          <fieldset disabled={pending} className="grid min-w-0 gap-4">
            <TextField
              label="Email address"
              name="email"
              type="email"
              autoComplete="username"
              required
              defaultValue={new URLSearchParams(window.location.search).get('email') ?? ''}
              error={errors.email?.[0]}
            />
            <PasswordField
              label="New password"
              name="password"
              autoComplete="new-password"
              required
              hint="Use at least 8 characters."
              error={errors.password?.[0]}
            />
            <Button type="submit" pendingLabel={pending ? 'Saving…' : undefined}>Change password</Button>
          </fieldset>
        </form>
      )}
      <FormFeedback
        error={failure}
        pending={pending ? 'Changing your password.' : undefined}
        success={done ? 'Your password has been changed. You can sign in with it now.' : undefined}
      />
    </PublicLayout>
  );
}
