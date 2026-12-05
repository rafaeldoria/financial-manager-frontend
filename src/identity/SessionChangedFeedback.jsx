import { useEffect, useRef } from 'react';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';

export default function SessionChangedFeedback() {
  const reloadRef = useRef(null);

  useEffect(() => {
    if (document.activeElement === document.body) reloadRef.current?.focus();
  }, []);

  return (
    <>
      <FormFeedback error="Reload this page to confirm your current session." />
      <div className="mt-4">
        <Button ref={reloadRef} variant="secondary" onClick={() => window.location.reload()}>Reload page</Button>
      </div>
    </>
  );
}
