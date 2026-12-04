import { useEffect, useState } from 'react';

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');

function isDarkTheme() {
  const theme = document.documentElement.dataset.theme;
  return theme ? theme === 'dark' : systemTheme.matches;
}

export default function ThemeToggle() {
  const [dark, setDark] = useState(isDarkTheme);

  useEffect(() => {
    function syncTheme() {
      setDark(isDarkTheme());
    }

    systemTheme.addEventListener('change', syncTheme);
    syncTheme();
    return () => systemTheme.removeEventListener('change', syncTheme);
  }, []);

  function toggleTheme() {
    const nextDark = !isDarkTheme();
    const theme = nextDark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    setDark(nextDark);

    try {
      localStorage.setItem('financial-manager-theme', theme);
    } catch {
      // The selection still applies to this page when storage is unavailable.
    }
  }

  return (
    <button
      type="button"
      aria-label="Dark theme"
      aria-pressed={dark}
      title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={toggleTheme}
      className="grid size-11 shrink-0 place-items-center rounded-control border border-control text-ink hover:bg-accent-tint"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        {dark ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4" />
          </>
        ) : <path d="M20.5 15.4A8.75 8.75 0 0 1 8.6 3.5a8.75 8.75 0 1 0 11.9 11.9Z" />}
      </svg>
    </button>
  );
}
