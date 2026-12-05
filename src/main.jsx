import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import AccountsPage from './accounts/AccountsPage.jsx';
import LoginPage from './identity/LoginPage.jsx';
import RegistrationPage from './identity/RegistrationPage.jsx';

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
} else if (window.location.pathname === '/register') {
  render(RegistrationPage);
} else if (window.location.pathname === '/login') {
  render(LoginPage);
} else if (window.location.pathname === '/accounts') {
  render(AccountsPage);
} else {
  render(App);
}
