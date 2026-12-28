import { useEffect, useState } from 'react';
import { getCurrentUser } from './session.js';

/**
 * Asks who is signed in. `user` is `undefined` while checking and `null` for a visitor;
 * `failure` is set when the server gave no answer.
 */
export function useSessionCheck() {
  const [check, setCheck] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    getCurrentUser(controller.signal).then(
      (user) => { if (!controller.signal.aborted) setCheck({ user }); },
      (failure) => { if (!controller.signal.aborted) setCheck({ failure }); },
    );
    return () => controller.abort();
  }, []);

  return check;
}
