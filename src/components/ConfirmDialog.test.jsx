import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ConfirmDialog from './ConfirmDialog.jsx';

const show = (props) => render(<ConfirmDialog open title="Delete it?" confirmLabel="Delete" onCancel={() => {}} onConfirm={() => {}} {...props}>Details</ConfirmDialog>);

describe('ConfirmDialog', () => {
  it('opens as a modal with focus on Cancel, so a stray Enter cannot confirm', () => {
    show();
    expect(screen.getByRole('dialog', { name: 'Delete it?' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('cancels with Escape', () => {
    const onCancel = vi.fn();
    show({ onCancel });
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('cannot be dismissed while the action is pending', async () => {
    const onCancel = vi.fn();
    show({ onCancel, pending: true });
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Delete' }).disabled).toBe(true);
  });

  it('confirms on submit and shows the error while open', async () => {
    const onConfirm = vi.fn();
    show({ onConfirm, error: 'Refused.' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Refused.')).toBeTruthy();
  });

  it('shows no error text while closed', () => {
    show({ open: false, error: 'Refused.' });
    expect(screen.queryByText('Refused.')).toBeNull();
  });
});
