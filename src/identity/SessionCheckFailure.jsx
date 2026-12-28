import { errorMessage } from '../api/client.js';
import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import SessionChangedFeedback from './SessionChangedFeedback.jsx';

/** What Home, Login, and Verify Email show when the session cannot be checked. */
export default function SessionCheckFailure({ failure }) {
  if (failure.kind === 'session-changed') return <SessionChangedFeedback />;

  return (
    <>
      <FormFeedback error={errorMessage(failure, 'We could not check your session.')} />
      <div className="mt-4"><Button onClick={() => window.location.reload()}>Try again</Button></div>
    </>
  );
}
