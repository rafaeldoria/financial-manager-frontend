import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';

const root = createRoot(document.getElementById('root'));

function render(Page) {
  root.render(
    <StrictMode>
      <Page />
    </StrictMode>,
  );
}

if (import.meta.env.DEV && window.location.pathname === '/foundation') {
  import('./foundation/FoundationPreview.jsx').then(({ default: FoundationPreview }) => {
    render(FoundationPreview);
  });
} else {
  render(App);
}
