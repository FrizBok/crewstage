'use client';

import { type ReactNode, useActionState, useRef } from 'react';
import type { FormState } from '../server/form.ts';
import { FormError, SubmitButton } from './form.tsx';

type Action = (state: FormState, data: FormData) => Promise<FormState>;

/** Knopf, der etwas Folgenreiches erst nach einer Rückfrage tut. */
export function ConfirmButton({
  label,
  icon,
  question,
  confirm,
  action,
  children,
}: {
  label: string;
  /** Am Handy steht dann nur das Symbol da, für Knöpfe in engen Zeilen. */
  icon?: ReactNode;
  question: string;
  /** Wiederholt das Verb der Frage. */
  confirm: string;
  action: Action;
  /** Nennt die Folge. */
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, formAction] = useActionState(action, {});
  return (
    <>
      <button
        type="button"
        className="cs-button cs-button--quiet"
        onClick={() => dialog.current?.showModal()}
      >
        {icon}
        {icon ? <span className="app-wide-text">{label}</span> : label}
      </button>
      <dialog ref={dialog} className="cs-dialog" aria-label={question}>
        <h2 className="cs-title-2">{question}</h2>
        <p>{children}</p>
        <FormError state={state} />
        <div className="cs-dialog__actions">
          <button
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => dialog.current?.close()}
          >
            Abbrechen
          </button>
          <form action={formAction}>
            <SubmitButton variant="danger">{confirm}</SubmitButton>
          </form>
        </div>
      </dialog>
    </>
  );
}

/** Knopf, der sofort handelt, weil es sich leicht zurücknehmen lässt. */
export function ActionButton({
  action,
  children,
  variant = 'secondary',
}: {
  action: Action;
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'quiet';
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction}>
      <FormError state={state} />
      <SubmitButton variant={variant}>{children}</SubmitButton>
    </form>
  );
}
