'use client';

import { useActionState } from 'react';
import { SubmitButton } from '../../../../components/form.tsx';
import { ScanAnswer, scanActions, type ScanMode } from './scan-answer.tsx';

/** Laden oder Zurücknehmen direkt in der Zeile, ohne Scan: ein Case oder eine Menge. */
export function QuickScan({
  orderId,
  mode,
  item,
}: {
  orderId: string;
  mode: ScanMode;
  item: { text: string } | { articleId: string; name: string; suggested: number };
}) {
  const [state, action] = useActionState(scanActions[mode].bind(null, orderId), {});
  const label = mode === 'load' ? 'Laden' : 'Zurück';
  return (
    <div className="app-book__side app-noprint">
      <form className="app-book__form" action={action} noValidate>
        {'text' in item ? (
          <input type="hidden" name="text" value={item.text} />
        ) : (
          <>
            <input type="hidden" name="articleId" value={item.articleId} />
            <input
              className="cs-input"
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              aria-label={`Stückzahl ${item.name}`}
              aria-invalid={state.errors?.amount ? true : undefined}
              defaultValue={state.values?.amount ?? item.suggested}
            />
          </>
        )}
        <SubmitButton variant="secondary">{label}</SubmitButton>
      </form>
      {state.errors?.amount && <span className="cs-field__error">{state.errors.amount}</span>}
      {/* Die Zeile zeigt das Ergebnis selbst, und die Stückzahl steht schon im Feld. */}
      <ScanAnswer
        orderId={orderId}
        mode={mode}
        state={{ ...state, done: undefined, errors: withoutAmount(state.errors) }}
        action={action}
      />
    </div>
  );
}

function withoutAmount(errors: Record<string, string> | undefined) {
  return errors && Object.fromEntries(Object.entries(errors).filter(([name]) => name !== 'amount'));
}
