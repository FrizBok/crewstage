'use client';

import { Check, TriangleAlert } from 'lucide-react';
import { useFormStatus } from 'react-dom';
import type { FormState } from '../server/form.ts';

export function SubmitButton({
  children,
  variant = 'primary',
}: {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
}) {
  const { pending } = useFormStatus();
  return (
    <button className={`cs-button cs-button--${variant}`} type="submit" disabled={pending}>
      {children}
    </button>
  );
}

export function FormError({ state }: { state: FormState }) {
  const message = state.errors?.form;
  return (
    <div role="alert">
      {message && (
        <div className="cs-notice cs-notice--danger">
          <TriangleAlert className="cs-icon" aria-hidden />
          <p className="cs-notice__text">{message}</p>
        </div>
      )}
    </div>
  );
}

export function DoneMessage({ state }: { state: FormState }) {
  return (
    <span role="status">
      {state.done && (
        <span className="cs-status cs-status--done">
          <Check className="cs-icon" aria-hidden />
          {state.done}
        </span>
      )}
    </span>
  );
}
