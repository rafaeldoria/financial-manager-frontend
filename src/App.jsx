import { useEffect, useState } from 'react';

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/+$/, '');

export default function App() {
  const [status, setStatus] = useState('Checking the API…');

  useEffect(() => {
    const controller = new AbortController();

    fetch(`${apiBaseUrl}/health`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('API health check failed');
        return response.json();
      })
      .then(({ database }) => setStatus(database === 'connected' ? 'API and MySQL are ready.' : 'MySQL is unavailable.'))
      .catch(() => {
        if (!controller.signal.aborted) setStatus('Could not reach the API and MySQL.');
      });

    return () => controller.abort();
  }, []);

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <h1 className="text-page font-semibold">App Local</h1>
      <p className="mt-2 text-muted" role="status">{status}</p>
      <div className="mt-4 flex flex-wrap gap-4">
        <a className="font-semibold text-accent underline" href="/login">Sign in</a>
        <a className="font-semibold text-accent underline" href="/register">Create an account</a>
      </div>
    </main>
  );
}
