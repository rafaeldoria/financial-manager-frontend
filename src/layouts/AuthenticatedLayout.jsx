import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import ConnectionStatus from '../components/ConnectionStatus.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import SignOutButton from '../identity/SignOutButton.jsx';
import Brand from './Brand.jsx';
import SkipLink from './SkipLink.jsx';

function Navigation({ items }) {
  return (
    <nav aria-label="Primary navigation">
      <ul className="grid gap-1">
        {items.map(({ href, label, current }) => (
          <li key={href}>
            <a
              href={href}
              aria-current={current ? 'page' : undefined}
              className="flex min-h-11 items-center rounded-control border-s-2 border-transparent px-3 py-2 text-sm font-medium text-muted hover:bg-canvas aria-[current=page]:border-accent aria-[current=page]:bg-accent-tint aria-[current=page]:text-accent"
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function AuthenticatedLayout({ navigation, title, action, headerContent, children }) {
  const drawerRef = useRef(null);
  const triggerRef = useRef(null);
  const mainRef = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Match Tailwind's lg breakpoint so an open modal cannot block the desktop layout.
    const desktop = window.matchMedia('(min-width: 64rem)');
    const drawer = drawerRef.current;
    function closeOnDesktop(event) {
      if (event.matches && drawer.open) drawer.close();
    }

    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  function openDrawer() {
    drawerRef.current.showModal();
    setOpen(true);
  }

  function restoreFocus() {
    setOpen(false);
    const focusTarget = triggerRef.current.getClientRects().length ? triggerRef.current : mainRef.current;
    focusTarget.focus();
  }

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <SkipLink />
      <aside className="hidden border-e border-divider bg-surface p-4 lg:block">
        <div className="mb-8 px-2 pt-2"><Brand /></div>
        <Navigation items={navigation} />
      </aside>
      <div className="min-w-0">
        <header className="flex min-h-16 flex-wrap items-center gap-3 border-b border-divider bg-surface px-4 py-2 sm:px-6 lg:justify-end lg:px-8">
          <div className="flex items-center gap-3 lg:hidden">
            <button
              ref={triggerRef}
              type="button"
              aria-label="Open navigation"
              aria-controls="navigation-drawer"
              aria-expanded={open}
              onClick={openDrawer}
              className="grid size-11 shrink-0 place-items-center rounded-control border border-control hover:bg-accent-tint"
            >
              <span aria-hidden="true" className="grid gap-1.5">
                <span className="h-px w-4 bg-current" />
                <span className="h-px w-4 bg-current" />
                <span className="h-px w-4 bg-current" />
              </span>
            </button>
            <Brand />
          </div>
          <div className="ms-auto flex flex-wrap items-center justify-end gap-3">
            {headerContent}
            <SignOutButton />
            <ThemeToggle />
          </div>
        </header>
        <main ref={mainRef} id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-page font-semibold tracking-tight">{title}</h1>
            {action}
          </div>
          {children}
          <ConnectionStatus />
        </main>
      </div>
      <dialog
        id="navigation-drawer"
        ref={drawerRef}
        aria-labelledby="navigation-title"
        onClose={restoreFocus}
        className="fixed inset-y-0 start-0 m-0 h-dvh max-h-none w-72 max-w-[calc(100%-2rem)] overflow-auto border-e border-divider bg-surface p-4 text-ink shadow-xl backdrop:bg-scrim/40"
      >
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h2 id="navigation-title" className="text-section font-semibold">Navigation</h2>
          <Button variant="secondary" onClick={() => drawerRef.current.close()}>Close</Button>
        </div>
        <Navigation items={navigation} />
      </dialog>
    </div>
  );
}
