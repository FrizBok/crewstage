'use client';

import { Check, TriangleAlert } from 'lucide-react';
import { useActionState } from 'react';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import { type ScanState, loadItem, markDefective, takeBackItem } from '../actions.ts';

export type ScanMode = 'load' | 'return';
export const scanActions = { load: loadItem, return: takeBackItem };
export type ScanAction = (data: FormData) => void;

/** Antwort auf einen Scan: Bestätigung, Rückfrage oder die Frage nach der Stückzahl. */
export function ScanAnswer({
  mode,
  state,
  action,
}: {
  mode: ScanMode;
  state: ScanState;
  action: ScanAction;
}) {
  const { done, question, retry, amount, device, errors } = state;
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
            {device && <DefectForm key={device.id} id={device.id} />}
          </div>
        )}
      </div>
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

function DefectForm({ id }: { id: string }) {
  const [state, action] = useActionState(markDefective.bind(null, id), {});
  return (
    <form action={action}>
      <FormError state={state} />
      {state.done ? (
        <DoneMessage state={state} />
      ) : (
        <SubmitButton variant="secondary">Als defekt markieren</SubmitButton>
      )}
    </form>
  );
}
