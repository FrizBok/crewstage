'use client';

import { ScanLine } from 'lucide-react';
import { startTransition, useActionState, useRef, useState } from 'react';
import { TextField } from '../../../../components/fields.tsx';
import { SubmitButton } from '../../../../components/form.tsx';
import { Scanner } from '../../../../components/scanner.tsx';
import { ScanAnswer, scanActions, type ScanMode } from './scan-answer.tsx';

/** Laden oder Zurücknehmen per Kamera, Handscanner oder getippter Nummer. */
export function ScanPanel({ orderId, mode }: { orderId: string; mode: ScanMode }) {
  const [state, action] = useActionState(scanActions[mode].bind(null, orderId), {});
  const [isFilming, setFilming] = useState(false);
  const panel = useRef<HTMLElement>(null);
  return (
    <section className="app-scan app-noprint" ref={panel} aria-label="Scannen">
      {isFilming && (
        <Scanner
          onCode={(text) => {
            const data = new FormData();
            data.set('text', text);
            startTransition(() => action(data));
          }}
        />
      )}
      <ScanAnswer orderId={orderId} mode={mode} state={state} action={action} />
      <form className="app-form app-form--inline" action={action} noValidate>
        <TextField
          name="text"
          label="Nummer oder Handscanner"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          hint="Geräte-ID, Inventarnummer, Seriennummer oder die Kennung unter dem QR-Code."
          // Der Fehler steht schon groß darüber.
          state={state.errors?.text ? {} : state}
        />
        <SubmitButton variant="secondary">{mode === 'load' ? 'Laden' : 'Zurück'}</SubmitButton>
      </form>
      <button
        type="button"
        className={`cs-button cs-button--${isFilming ? 'secondary' : 'primary app-scan__start'}`}
        onClick={() => {
          setFilming(!isFilming);
          panel.current?.scrollIntoView({ block: 'start' });
        }}
      >
        <ScanLine className="cs-icon" aria-hidden />
        {isFilming ? 'Kamera ausschalten' : 'Mit der Kamera scannen'}
      </button>
    </section>
  );
}
