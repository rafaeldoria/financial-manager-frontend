import { useEffect } from 'react';
import PublicLayout from '../layouts/PublicLayout.jsx';
import SessionCheckFailure from './SessionCheckFailure.jsx';
import { useSessionCheck } from './useSessionCheck.js';

/** The entry point: sends a signed-in user to the dashboard and everyone else to sign in. */
export default function HomePage() {
  const { user, failure } = useSessionCheck();

  useEffect(() => {
    if (user === undefined) return;
    window.location.replace(user ? (user.email_verified ? '/dashboard' : '/verify-email') : '/login');
  }, [user]);

  return (
    <PublicLayout title="Financial Manager">
      {failure ? <SessionCheckFailure failure={failure} /> : <p role="status" className="text-muted">Opening your workspace…</p>}
    </PublicLayout>
  );
}
