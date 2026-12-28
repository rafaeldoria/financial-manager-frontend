import { loadOne } from '../api/client.js';
import { useProtectedPage } from '../api/hooks.js';
import ProtectedPage from '../components/ProtectedPage.jsx';
import { financialNavigation } from '../layouts/financialNavigation.js';
import ProfileForm from './ProfileForm.jsx';

const navigation = financialNavigation('/account');

export default function ProfilePage() {
  const [view, setView, retry] = useProtectedPage((signal) => loadOne('/api/profile', signal), []);

  return (
    <ProtectedPage view={view} onRetry={retry} title="Account" subject="your profile" navigation={navigation}>
      <div className="max-w-md">
        <p className="wrap-anywhere mb-4 text-muted">
          Signed in as <strong className="font-semibold text-ink">{view.data?.email}</strong>
        </p>
        <ProfileForm
          profile={view.data}
          sessionContext={view.sessionContext}
          onSave={(profile) => setView((current) => (current.status === 'ready' ? { ...current, data: profile } : current))}
          onAccessChange={({ status, retryAfter }) => setView({ status, retryAfter })}
        />
      </div>
    </ProtectedPage>
  );
}
