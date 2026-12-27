'use client';

import { Check, Printer } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';
import { SelectField, TextField } from '../../../../components/fields.tsx';
import { markPrinted } from './actions.ts';
import { type FormatName, formats } from './formats.ts';

export function PrintPanel({
  ids,
  format,
  first,
}: {
  /** Was nach dem Drucken als erledigt gilt. */
  ids: string[];
  format: FormatName;
  first: number;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [wasPrinted, setWasPrinted] = useState(false);
  const [isPending, startTransition] = useTransition();
  const show = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(name, value);
    startTransition(() => router.replace(`${path}?${next}`, { scroll: false }));
  };
  return (
    <>
      <div className="app-form">
        <SelectField
          name="format"
          label="Etiketten"
          defaultValue={format}
          options={Object.entries(formats).map(([value, { name }]) => ({ value, label: name }))}
          onChange={(event) => show('format', event.target.value)}
        />
        {format === 'bogen' && (
          <TextField
            key={first}
            name="ab"
            label="Erstes freies Etikett auf dem Bogen"
            type="number"
            min={1}
            max={formats.bogen.perPage}
            hint="Gezählt von links nach rechts. Bei einem neuen Bogen ist es die 1."
            defaultValue={first}
            onBlur={(event) => show('ab', event.target.value)}
          />
        )}
      </div>
      <div className="app-actions">
        <button
          type="button"
          className="cs-button cs-button--primary"
          disabled={isPending}
          onClick={() => {
            print();
            setWasPrinted(true);
          }}
        >
          <Printer className="cs-icon" aria-hidden />
          Drucken
        </button>
        <span className="cs-small cs-muted">
          Stell im Druckfenster „Tatsächliche Größe“ oder 100 % ein, ohne Ränder.
        </span>
      </div>
      {wasPrinted && ids.length > 0 && (
        <div className="cs-notice" role="status">
          <p className="cs-notice__text cs-strong">Sind die Etiketten richtig herausgekommen?</p>
          <button
            type="button"
            className="cs-button cs-button--secondary"
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                await markPrinted(ids);
                setWasPrinted(false);
              })
            }
          >
            <Check className="cs-icon" aria-hidden />
            Ja, als gedruckt abhaken
          </button>
        </div>
      )}
    </>
  );
}
