import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import PasswordField from '../components/PasswordField.jsx';
import TextField from '../components/TextField.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { registerUser } from './registerUser.js';

export default function RegistrationPage() {
  const formRef = useRef(null);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [registered, setRegistered] = useState(false);

  useEffect(() => {
    if (!pending && (errors.email || errors.password)) {
      formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
    }
  }, [errors, pending]);

  async function submit(event) {
    event.preventDefault();
    if (pending || registered) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setFailure('');
    setErrors({});

    try {
      const result = await registerUser({
        email: data.get('email'),
        password: data.get('password'),
      });

      if (result) {
        setErrors(result.errors ?? {});
        setFailure(result.message ?? 'Check the highlighted fields and try again.');
      } else {
        form.reset();
        setRegistered(true);
      }
    } catch {
      setFailure('We could not create your account. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <PublicLayout
      title="Create an account"
      footer={(
        <p className="mt-4 text-center">
          <a className="font-semibold text-accent underline" href="/login">Sign in</a>
        </p>
      )}
    >
      {!registered && (
        <form ref={formRef} onSubmit={submit} aria-busy={pending}>
          <fieldset disabled={pending} className="grid min-w-0 gap-4">
            <TextField
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              required
              error={errors.email?.[0]}
            />
            <PasswordField
              label="Password"
              name="password"
              autoComplete="new-password"
              required
              hint="Use at least 8 characters."
              error={errors.password?.[0]}
            />
            <Button type="submit" pendingLabel={pending ? 'Creating account…' : undefined}>
              Create account
            </Button>
          </fieldset>
        </form>
      )}
      <FormFeedback
        error={failure}
        pending={pending ? 'Creating your account.' : undefined}
        success={registered ? 'Your account has been created. Check your email for the link that verifies your address, then sign in.' : undefined}
      />
    </PublicLayout>
  );
}
