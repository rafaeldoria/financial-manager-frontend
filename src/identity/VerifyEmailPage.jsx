import { useEffect, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import { link } from '../components/styles.js';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { resendVerification } from './emailFlows.js';
import SignOutButton from './SignOutButton.jsx';
import { getCurrentUser, watchSessionChanges } from './session.js';

/** The notice for unverified users and the landing page of the emailed link (`?status=verified|invalid`). */
export default function VerifyEmailPage() {
  const status = new URLSearchParams(window.location.search).get('status');
  const [user, setUser] = useState(undefined);
  const [sessionError, setSessionError] = useState(false);
  const [pending, setPending] = useState(false);
  const [resent, setResent] = useState(false);
  const [failure, setFailure] = useState('');

  useEffect(() => watchSessionChanges(() => window.location.reload()), []);

  useEffect(() => {
    const controller = new AbortController();
    getCurrentUser(controller.signal).then(setUser).catch(() => {
      if (!controller.signal.aborted) setSessionError(true);
    });
    return () => controller.abort();
  }, []);

  async function resend() {
    if (pending) return;

    setPending(true);
    setFailure('');
    setResent(false);
    try {
      const result = await resendVerification();
      if (result.message) setFailure(result.message);
      else setResent(true);
    } catch {
      setFailure('We could not send the email. Try again.');
    } finally {
      setPending(false);
    }
  }

  const unverified = Boolean(user) && !user.email_verified;
  const verified = status === 'verified' || (Boolean(user) && user.email_verified);

  return (
    <PublicLayout title="Verify your email" headerContent={user ? <SignOutButton /> : undefined}>
      {user === undefined && !sessionError && <p role="status" className="text-muted">Checking your session…</p>}
      {sessionError && (
        <>
          <FormFeedback error="We could not check your session." />
          <div className="mt-4"><Button onClick={() => window.location.reload()}>Try again</Button></div>
        </>
      )}
      {status === 'invalid' && <FormFeedback error="This verification link is invalid or has expired." />}
      {verified && (
        <>
          <FormFeedback success="Your email address is verified." />
          {user !== undefined && <div className="mt-4"><a className={link} href={user ? '/dashboard' : '/login'}>{user ? 'Open the dashboard' : 'Sign in'}</a></div>}
        </>
      )}
      {!verified && user === null && (
        <>
          <p className="text-muted">Open the link we emailed you to verify your address. Sign in to request a new link.</p>
          <div className="mt-4"><a className={link} href="/login">Sign in</a></div>
        </>
      )}
      {unverified && !verified && (
        <>
          <p className="wrap-anywhere text-muted">
            We sent a verification link to <strong className="font-semibold text-ink">{user.email}</strong>. Open it to use your account. The link expires in 60 minutes.
          </p>
          <div className="mt-4">
            <Button onClick={resend} pendingLabel={pending ? 'Sending…' : undefined}>Resend verification email</Button>
          </div>
          <FormFeedback
            error={failure}
            pending={pending ? 'Sending the verification email.' : undefined}
            success={resent ? 'A new verification link is on its way.' : undefined}
          />
        </>
      )}
    </PublicLayout>
  );
}
