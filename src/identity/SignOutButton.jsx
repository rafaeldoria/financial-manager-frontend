import { useState } from 'react';
import Button from '../components/Button.jsx';
import { logOut } from './session.js';

export default function SignOutButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    if (pending) return;

    setPending(true);
    setFailed(false);
    try {
      await logOut();
      window.location.assign('/login');
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <>
      <div role="alert" aria-atomic="true">
        {failed && <p className="text-sm font-medium text-danger">We could not sign you out. Try again.</p>}
      </div>
      <Button variant="secondary" onClick={signOut} pendingLabel={pending ? 'Signing out…' : undefined}>Sign out</Button>
    </>
  );
}
