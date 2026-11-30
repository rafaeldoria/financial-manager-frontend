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
    <main>
      <h1>App Local</h1>
      <p role="status">{status}</p>
    </main>
  );
}
