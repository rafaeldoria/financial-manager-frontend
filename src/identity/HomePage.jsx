import { useEffect, useState } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { getCurrentUser } from './session.js';

/** The entry point: sends a signed-in user to the dashboard and everyone else to sign in. */
export default function HomePage() {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getCurrentUser(controller.signal).then((user) => {
      window.location.replace(user ? (user.email_verified ? '/dashboard' : '/verify-email') : '/login');
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, []);

  return (
    <PublicLayout title="Financial Manager">
      {failed ? (
        <>
          <FormFeedback error="We could not check your session." />
          <div className="mt-4"><Button onClick={() => window.location.reload()}>Try again</Button></div>
        </>
      ) : <p role="status" className="text-muted">Opening your workspace…</p>}
    </PublicLayout>
  );
}
