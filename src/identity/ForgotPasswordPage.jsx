import { useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import TextField from '../components/TextField.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { requestPasswordReset } from './emailFlows.js';

export default function ForgotPasswordPage() {
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [sent, setSent] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;

    const email = new FormData(event.currentTarget).get('email');
    setPending(true);
    setFailure('');
    setErrors({});

    try {
      const result = await requestPasswordReset(email);
      if (result.message) {
        setErrors(result.errors ?? {});
        setFailure(result.message);
      } else {
        setSent(true);
      }
    } catch {
      setFailure('We could not send the request. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <PublicLayout
      title="Forgot password"
      description="Enter your email address and we will send a link to choose a new password."
      footer={<p className="mt-4 text-center"><a className="font-semibold text-accent underline" href="/login">Back to sign in</a></p>}
    >
      {!sent && (
        <form onSubmit={submit} aria-busy={pending}>
          <fieldset disabled={pending} className="grid min-w-0 gap-4">
            <TextField label="Email address" name="email" type="email" autoComplete="email" required error={errors.email?.[0]} />
            <Button type="submit" pendingLabel={pending ? 'Sending…' : undefined}>Send reset link</Button>
          </fieldset>
        </form>
      )}
      <FormFeedback
        error={failure}
        pending={pending ? 'Sending the reset link.' : undefined}
        success={sent ? 'If the address belongs to a verified account, a reset link is on its way. It expires in 60 minutes.' : undefined}
      />
    </PublicLayout>
  );
}
