'use client';

import { useActionState } from 'react';
import { TextField } from '../../../../components/fields.tsx';
import { DoneMessage, SubmitButton } from '../../../../components/form.tsx';
import {
  type DocumentKind,
  documentKinds,
  kindLabels,
} from '../../../../server/documents/model.ts';
import { saveLegal, saveNumbers } from './actions.ts';

type Legal = Record<
  'owners' | 'registerEntry' | 'taxNumber' | 'vatId' | 'website' | 'bankName' | 'iban' | 'bic',
  string
>;

export function LegalForm({ company }: { company: Legal }) {
  const [state, action] = useActionState(saveLegal, {});
  const field = (name: keyof Legal, label: string) => ({
    name,
    label,
    defaultValue: company[name],
    autoComplete: 'off',
    state,
  });
  return (
    <form className="app-form" action={action} noValidate>
      <TextField
        {...field('owners', 'Inhaber oder Geschäftsführung')}
        placeholder="Inhaberin: Erika Beispiel"
        hint="Steht so auf dem Beleg. Pflicht auf Geschäftsbriefen, mit ausgeschriebenem Vornamen, bei einer GmbH oder UG alle Geschäftsführer."
      />
      <TextField
        {...field('registerEntry', 'Registereintrag')}
        placeholder="Amtsgericht Musterstadt, HRB 1234"
        hint="Nur, wenn eure Firma im Handelsregister steht. Dann ist er Pflicht."
      />
      <div className="app-pair app-pair--even">
        <TextField {...field('taxNumber', 'Steuernummer')} />
        <TextField {...field('vatId', 'Umsatzsteuer-ID')} placeholder="DE123456789" />
      </div>
      <TextField {...field('website', 'Webseite')} autoCapitalize="none" />
      <TextField {...field('bankName', 'Bank')} />
      <TextField {...field('iban', 'IBAN')} autoCapitalize="characters" spellCheck={false} />
      <TextField {...field('bic', 'BIC')} autoCapitalize="characters" spellCheck={false} />
      <div className="app-actions">
        <SubmitButton>Speichern</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

export function NumbersForm({
  ranges,
}: {
  ranges: Record<DocumentKind, { pattern: string; number: string; sequence: number }>;
}) {
  const [state, action] = useActionState(saveNumbers, {});
  return (
    <form className="app-form" action={action} noValidate>
      {documentKinds.map((kind) => {
        const { pattern, number, sequence } = ranges[kind];
        return (
          <div className="app-pair app-pair--wide-first" key={`${kind}${number}`}>
            <TextField
              name={`${kind}Pattern`}
              label={kindLabels[kind]}
              autoComplete="off"
              spellCheck={false}
              defaultValue={pattern}
              hint={`Als Nächstes kommt ${number}`}
              state={state}
            />
            <TextField
              name={`${kind}Start`}
              label="Nächste Nummer"
              inputMode="numeric"
              autoComplete="off"
              defaultValue={String(sequence)}
              state={state}
            />
          </div>
        );
      })}
      <div className="app-actions">
        <SubmitButton>Speichern</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}
