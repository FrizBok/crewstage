'use client';

import { Check, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import type { ScanResult } from '../../../../server/orders/loading.ts';
import { reportReturned } from '../../werkstatt/actions.ts';
import { reportHref } from '../../werkstatt/_teile/links.ts';
import { type ScanState, loadItem, takeBackItem } from '../actions.ts';

export type ScanMode = 'load' | 'return';
export const scanActions = { load: loadItem, return: takeBackItem };
export type ScanAction = (data: FormData) => void;

/** Antwort auf einen Scan: Bestätigung, Rückfrage oder die Frage nach der Stückzahl. */
export function ScanAnswer({
  orderId,
  mode,
  state,
  action,
}: {
  orderId: string;
  mode: ScanMode;
  state: ScanState;
  action: ScanAction;
}) {
  const { done, question, retry, amount, returned, errors } = state;
  // Ein Fehler bei der Stückzahl lässt die Frage danach stehen.
  const articleId = amount?.articleId ?? (errors?.amount && state.values?.articleId);
  return (
    <>
      <div role="alert">
        {errors?.text && (
          <div className="cs-notice cs-notice--danger">
            <TriangleAlert className="cs-icon" aria-hidden />
            <p className="cs-notice__text cs-strong">{errors.text}</p>
          </div>
        )}
        {question && (
          <form className="cs-notice cs-notice--warning" action={action}>
            <TriangleAlert className="cs-icon" aria-hidden />
            <p className="cs-notice__text cs-strong">{question}</p>
            {Object.entries(retry ?? {}).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <input type="hidden" name="confirmed" value="1" />
            <SubmitButton variant="secondary">Trotzdem laden</SubmitButton>
          </form>
        )}
      </div>
      <FormError state={state} />
      <div role="status">
        {done && (
          <div className="cs-notice">
            <Check className="cs-icon" aria-hidden />
            <p className="cs-notice__text cs-strong">{done}</p>
            {returned?.type === 'article' && (
              <Link
                className="cs-button cs-button--secondary"
                href={reportHref(returned, { auftrag: orderId, von: 'ruecknahme' })}
              >
                Defekt melden
              </Link>
            )}
          </div>
        )}
      </div>
      {done && returned?.type === 'device' && (
        <DefectForm key={returned.id} orderId={orderId} device={returned} />
      )}
      {articleId && (
        <form className="app-book__form" action={action} noValidate>
          <input type="hidden" name="articleId" value={articleId} />
          <label className="app-amount">
            <span className="cs-field__label">
              {amount ? `Wie viele Stück ${amount.name}?` : errors!.amount}
            </span>
            <input
              key={articleId}
              className="cs-input"
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={errors?.amount ? true : undefined}
              defaultValue={state.values?.amount ?? amount?.suggested}
              ref={(input) => input?.select()}
            />
          </label>
          <SubmitButton>{mode === 'load' ? 'Laden' : 'Zurücknehmen'}</SubmitButton>
        </form>
      )}
    </>
  );
}

/** Klappt erst auf, wenn wirklich etwas kaputt ist. Danach geht das Scannen gleich weiter. */
function DefectForm({
  orderId,
  device,
}: {
  orderId: string;
  device: NonNullable<ScanResult['returned']>;
}) {
  const [state, action] = useActionState(
    reportReturned.bind(null, { type: device.type, id: device.id }, orderId),
    {},
  );
  const [isOpen, setOpen] = useState(false);
  if (state.done) return <DoneMessage state={state} />;
  if (!isOpen) {
    return (
      <button
        type="button"
        className="cs-button cs-button--secondary"
        onClick={() => setOpen(true)}
      >
        Defekt melden
      </button>
    );
  }
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField
        name="title"
        label={`Was ist an ${device.name} kaputt?`}
        maxLength={120}
        autoComplete="off"
        autoFocus
        state={state}
      />
      <div className="app-actions">
        <SubmitButton variant="secondary">Defekt melden</SubmitButton>
        <Link
          className="cs-button cs-button--quiet"
          href={reportHref(device, { auftrag: orderId, von: 'ruecknahme' })}
        >
          Mit Foto
        </Link>
      </div>
    </form>
  );
}
