'use client';

import Link from 'next/link';
import { useActionState, useRef } from 'react';
import { TextAreaField, TextField } from '../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { PhotoField } from '../../../../components/photo-field.tsx';
import type { FormState } from '../../../../server/form.ts';

/** Melden und Bearbeiten. Beim Melden reicht ein Satz, der Rest ist freiwillig. */
export function RepairForm({
  action: save,
  repair,
  isNew = false,
  quantity,
  workshops,
  submit,
  cancelHref,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  repair: { title: string; description: string; blocksUse: boolean; workshop: string };
  isNew?: boolean;
  /** Nur bei Mengen: Vorschlag und Höchstzahl. */
  quantity?: { value: number | null; available: number | null };
  /** Bekannte Werkstätten als Vorschläge. Fehlt bei allen, die nur melden. */
  workshops?: string[];
  submit: string;
  cancelHref: string;
}) {
  const [state, action] = useActionState(save, {});
  // Neben dem Formular aufgehoben: React leert Dateifelder nach jedem Absenden, auch bei einem Fehler.
  const photo = useRef<File | null>(null);
  // Nach einem Fehler zählt, was gerade angehakt war. Ein leeres Kästchen schickt der Browser nicht mit.
  const blocksUse = state.values ? state.values.blocksUse === '1' : repair.blocksUse;
  return (
    <form
      className="app-form"
      noValidate
      action={(data) => {
        if (photo.current) data.set('photo', photo.current);
        action(data);
      }}
    >
      <FormError state={state} />
      <TextField
        name="title"
        label="Was ist kaputt oder zu tun?"
        placeholder="Wackelkontakt am Stecker"
        maxLength={120}
        autoComplete="off"
        defaultValue={repair.title}
        state={state}
      />
      {quantity && (
        <TextField
          name="quantity"
          label="Wie viele Stück?"
          inputMode="numeric"
          autoComplete="off"
          hint={
            quantity.available !== null
              ? `Davon sind ${quantity.available.toLocaleString('de-DE')} nicht in der Werkstatt.`
              : undefined
          }
          defaultValue={quantity.value?.toString()}
          state={state}
        />
      )}
      <TextAreaField
        name="description"
        label="Beschreibung (freiwillig)"
        defaultValue={repair.description}
        state={state}
      />
      {isNew && (
        <PhotoField
          label="Foto machen"
          error={state.errors?.photo}
          onPhoto={(file) => {
            photo.current = file;
          }}
        />
      )}
      <label className="app-check">
        <input
          key={String(blocksUse)}
          type="checkbox"
          name="blocksUse"
          value="1"
          defaultChecked={blocksUse}
        />
        <span>
          <span className="cs-strong">Nicht einsatzfähig</span>
          <br />
          <span className="cs-small cs-muted">Zählt bis zur Freigabe nicht als frei.</span>
        </span>
      </label>
      {workshops && (
        <>
          <TextField
            name="workshop"
            label="Fremde Werkstatt (freiwillig)"
            hint="Leer heißt: Ihr macht es selbst."
            autoComplete="off"
            list="workshops"
            defaultValue={repair.workshop}
            state={state}
          />
          <datalist id="workshops">
            {workshops.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </>
      )}
      <div className="app-actions">
        <SubmitButton>{submit}</SubmitButton>
        <Link className="cs-button cs-button--secondary" href={cancelHref}>
          Abbrechen
        </Link>
      </div>
    </form>
  );
}
