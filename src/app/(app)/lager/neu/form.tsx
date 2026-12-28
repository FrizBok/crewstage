'use client';

import { Check } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useEffect, useRef, useState } from 'react';
import { TextField } from '../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { PhotoField } from '../../../../components/photo-field.tsx';
import type { Taxation } from '../../../../server/taxation.ts';
import {
  ArticleFields,
  CountAndTag,
  DeviceFields,
  PriceFields,
} from '../_teile/article-fields.tsx';
import type { Option } from '../_teile/location-field.tsx';
import { createArticle, type CreateState } from '../actions.ts';

export function NewArticleForm({
  categories,
  nextTags,
  locations,
  showPrices,
  showValue,
  taxation,
  today,
}: {
  categories: Option[];
  /** Die nächste freie ID je Gewerk. */
  nextTags: Record<string, string | null>;
  locations: Option[];
  showPrices: boolean;
  showValue: boolean;
  taxation: Taxation;
  today: string;
}) {
  const [state, action] = useActionState(createArticle, {} as CreateState);
  const [kind, setKind] = useState('device');
  const [categoryId, setCategoryId] = useState(categories[0]?.value ?? '');
  const nextTag = nextTags[categoryId] ?? null;
  // Neben dem Formular aufgehoben: React leert Dateifelder nach jedem Absenden, auch bei einem Fehler.
  const photo = useRef<File | null>(null);
  const isQuantity = kind === 'quantity';
  const { created } = state;
  useEffect(() => {
    photo.current = null;
    // Die Bestätigung steht oben; am Handy ist man nach dem Absenden ganz unten.
    if (created) scrollTo({ top: 0 });
  }, [created]);

  return (
    <>
      {created && <Created {...created} />}
      <form
        className="app-form app-form--wide"
        noValidate
        action={(data) => {
          if (photo.current) data.set('photo', photo.current);
          action(data);
        }}
      >
        <FormError state={state} />
        <PhotoField
          key={created?.id}
          label="Foto aufnehmen"
          error={state.errors?.photo}
          onPhoto={(file) => {
            photo.current = file;
          }}
        />
        <fieldset className="app-choice">
          <legend className="cs-field__label">Wie willst du es führen?</legend>
          {[
            { value: 'device', label: 'Einzeln', text: 'Jedes Gerät mit eigenem QR-Etikett' },
            {
              value: 'quantity',
              label: 'Als Menge',
              text: 'Nur eine Stückzahl ohne eigene Nummern',
            },
          ].map((option) => (
            <label key={option.value}>
              <input
                type="radio"
                name="kind"
                value={option.value}
                // Mit „checked“ spränge die Auswahl zurück, wenn React das Formular nach dem Absenden leert.
                defaultChecked={kind === option.value}
                onChange={() => setKind(option.value)}
              />
              <span>
                <span className="cs-strong">{option.label}</span>
                <span className="cs-small cs-muted">{option.text}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <ArticleFields
          isQuantity={isQuantity}
          categories={categories}
          locations={locations}
          state={state}
          onCategory={setCategoryId}
        >
          {isQuantity ? (
            <TextField
              name="quantity"
              label="Stückzahl"
              inputMode="numeric"
              autoComplete="off"
              state={state}
            />
          ) : (
            // Der Schlüssel leert die Felder nach dem Anlegen.
            <CountAndTag key={created?.id} nextTag={nextTag} state={state} />
          )}
        </ArticleFields>
        {showPrices && <PriceFields taxation={taxation} state={state} />}
        {!isQuantity && <DeviceFields showValue={showValue} today={today} state={state} />}
        <div className="app-actions app-thumb-zone">
          <SubmitButton>Material anlegen</SubmitButton>
          <Link className="cs-button cs-button--secondary" href="/lager">
            {created ? 'Fertig' : 'Abbrechen'}
          </Link>
        </div>
      </form>
    </>
  );
}

function Created({ id, name, pieces, kind, tags }: NonNullable<CreateState['created']>) {
  return (
    <div className="cs-notice" role="status">
      <Check className="cs-icon" aria-hidden />
      <div className="cs-notice__text">
        <p className="cs-strong">{name} angelegt</p>
        <p className="cs-small cs-muted">
          {kind === 'device' ? (pieces === 1 ? '1 Gerät' : `${pieces} Geräte`) : `${pieces} Stück`}
          {tags && `, ${tags}`}. Gewerk und Lagerort bleiben für das nächste Teil stehen.
        </p>
      </div>
      <Link className="cs-button cs-button--quiet" href={`/lager/material/${id}`}>
        Ansehen
      </Link>
      {kind === 'device' && (
        <Link className="cs-button cs-button--quiet" href="/lager/etiketten">
          Etiketten
        </Link>
      )}
    </div>
  );
}
