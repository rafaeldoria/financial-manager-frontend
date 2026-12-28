import { useState } from 'react';
import TextField from './TextField.jsx';

export default function PasswordField(props) {
  const [visible, setVisible] = useState(false);

  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      // A revealed password must not be rewritten by the keyboard or sent to a spell checker.
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      action={(
        <button
          type="button"
          aria-label="Show password"
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
          className="grid size-11 shrink-0 place-items-center rounded-control border border-control text-ink enabled:hover:bg-accent-tint disabled:cursor-not-allowed disabled:border-divider disabled:bg-canvas disabled:text-muted"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2.5 12S6 5.5 12 5.5s9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="m4 4 16 16" />}
          </svg>
        </button>
      )}
    />
  );
}
