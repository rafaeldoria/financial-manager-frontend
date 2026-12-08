import { rateLimitMessage } from '../api/client.js';
import AuthenticatedLayout from '../layouts/AuthenticatedLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import SessionChangedFeedback from '../identity/SessionChangedFeedback.jsx';
import { link } from './styles.js';
import Button from './Button.jsx';
import FormFeedback from './FormFeedback.jsx';

/**
 * The shell of a signed-in page. It answers every state except `ready`, so a page only renders its content.
 * `subject` completes the messages: "Loading {subject}…", "We could not load {subject}."
 */
export default function ProtectedPage({ view, onRetry, title, subject, navigation, action, notFound, children }) {
  if (view.status === 'signed-out') {
    return <PublicLayout title={title}><p className="text-muted">Sign in to see {subject}.</p><a className={link} href="/login">Sign in</a></PublicLayout>;
  }

  return (
    <AuthenticatedLayout title={title} navigation={navigation} action={action}>
      {view.status === 'loading' && <p role="status" className="text-muted">Loading {subject}…</p>}
      {view.status === 'unverified' && <>
        <p role="status" className="text-muted">A verified email is required to see {subject}.</p>
        <a className={link} href="/verify-email">Verify your email</a>
      </>}
      {view.status === 'session-changed' && <SessionChangedFeedback />}
      {view.status === 'not-found' && <FormFeedback error={notFound ?? `We could not find ${subject}.`} />}
      {['error', 'rate-limited'].includes(view.status) && <>
        <FormFeedback error={view.status === 'rate-limited' ? rateLimitMessage(view) : view.message ?? `We could not load ${subject}.`} />
        <div className="mt-4"><Button variant="secondary" onClick={onRetry}>Try again</Button></div>
      </>}
      {view.status === 'ready' && children}
    </AuthenticatedLayout>
  );
}
