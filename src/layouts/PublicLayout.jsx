import ConnectionStatus from '../components/ConnectionStatus.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import Brand from './Brand.jsx';
import SkipLink from './SkipLink.jsx';

export default function PublicLayout({ title, description, footer, headerContent, children }) {
  return (
    <div className="min-h-svh">
      <SkipLink />
      <header className="border-b border-divider bg-surface">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <Brand />
          <div className="flex flex-wrap items-center gap-3">
            {headerContent}
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-md px-4 py-6 sm:py-12">
        <div className="rounded-panel border border-divider bg-surface p-4 sm:p-6">
          <h1 className="text-page font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-2 text-sm text-muted">{description}</p>}
          <div className="mt-6">{children}</div>
          <ConnectionStatus />
        </div>
        {footer}
      </main>
    </div>
  );
}
