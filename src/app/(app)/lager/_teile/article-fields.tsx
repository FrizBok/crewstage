'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import {
  DateField,
  SelectField,
  TextAreaField,
  TextField,
} from '../../../../components/fields.tsx';
import type { FormState } from '../../../../server/form.ts';
import { tagAfter } from '../../../../server/stock/tag-pattern.ts';
import { dailyRentLabel, type Taxation } from '../../../../server/taxation.ts';
import { LocationField, type Option } from './location-field.tsx';

export interface ArticleValues {
  name: string;
  description: string;
  note: string;
  categoryId: string;
  locationId: string | null;
  minStock: number | null;
  countedOnly: boolean;
}

/** Angaben, die beim Anlegen und beim Bearbeiten gleich sind. */
export function ArticleFields({
  article,
  isQuantity,
  categories,
  locations,
  state,
  onCategory,
  children,
}: {
  article?: ArticleValues;
  isQuantity: boolean;
  categories: Option[];
  locations: Option[];
  state: FormState;
  onCategory?: (id: string) => void;
  /** Was sich nach dem Gewerk richtet, steht gleich darunter. */
  children?: ReactNode;
}) {
  // Nach einem Fehler zählt, was gerade angehakt war. Ein leeres Kästchen schickt der Browser nicht mit.
  const countedOnly = state.values
    ? state.values.countedOnly === '1'
    : (article?.countedOnly ?? false);
  return (
    <>
      <TextField
        name="name"
        label="Bezeichnung"
        placeholder={isQuantity ? 'CEE-Kabel 32 A, 25 m' : 'Shure SM58'}
        autoComplete="off"
        defaultValue={article?.name}
        state={state}
      />
      <TextField
        name="description"
        label="Beschreibung (freiwillig)"
        placeholder={isQuantity ? undefined : 'Gesangsmikrofon'}
        autoComplete="off"
        defaultValue={article?.description}
        state={state}
      />
      <SelectField
        name="categoryId"
        label="Gewerk"
        defaultValue={article?.categoryId ?? categories[0]?.value}
        options={categories}
        onChange={(event) => onCategory?.(event.target.value)}
        state={state}
      />
      {children}
      <LocationField defaultValue={article?.locationId ?? ''} locations={locations} state={state} />
      {isQuantity && (
        <TextField
          name="minStock"
          label="Mindestbestand (freiwillig)"
          inputMode="numeric"
          autoComplete="off"
          hint="Liegt weniger im Lager, weist CrewStage darauf hin."
          defaultValue={article?.minStock ?? ''}
          state={state}
        />
      )}
      {!isQuantity && (
        <label className="app-check">
          <input
            key={String(countedOnly)}
            type="checkbox"
            name="countedOnly"
            value="1"
            defaultChecked={countedOnly}
          />
          <span>
            <span className="cs-strong">Beim Verleih nur zählen</span>
            <br />
            <span className="cs-small cs-muted">
              Für Kabel und Ähnliches: Beim Laden und bei der Rücknahme zählt nur die Stückzahl. Die
              Nummern brauchst du für Prüfungen und Defekte.
            </span>
          </span>
        </label>
      )}
      {article && (
        <TextAreaField
          name="note"
          label="Notiz (freiwillig)"
          defaultValue={article.note}
          state={state}
        />
      )}
    </>
  );
}

export function PriceFields({
  taxation,
  dailyPrice = '',
  pricing = 'daily',
  state,
}: {
  taxation: Taxation;
  dailyPrice?: string;
  pricing?: string;
  state: FormState;
}) {
  return (
    <div className="app-pair app-pair--even">
      <TextField
        name="dailyPrice"
        label={dailyRentLabel(taxation)}
        inputMode="decimal"
        placeholder="75,00"
        autoComplete="off"
        defaultValue={dailyPrice}
        state={state}
      />
      <SelectField
        name="pricing"
        label="Mehrere Tage"
        defaultValue={pricing}
        options={[
          { value: 'daily', label: 'Jeder Tag voll' },
          { value: 'scale', label: 'Nach Staffel' },
        ]}
        state={state}
      />
    </div>
  );
}

/**
 * Anzahl und erste ID neuer Geräte. Die nächste freie ID steht schon da und lässt sich ändern. Wer sie
 * stehen lässt, bekommt die beim Speichern freie, auch wenn inzwischen jemand anders angelegt hat.
 */
export function CountAndTag({ nextTag, state }: { nextTag: string | null; state: FormState }) {
  const [count, setCount] = useState(state.values?.count ?? '1');
  // Was von Hand eingetragen ist, gilt nur zu dem Vorschlag, der dabei im Feld stand.
  const [edited, setEdited] = useState<{ proposal: string | null; tag: string } | null>(null);
  const tag = edited?.proposal === nextTag ? edited.tag : (nextTag ?? '');
  const pieces = /^\d{1,3}$/.test(count.trim()) ? Number(count) : 1;
  const isSeries = pieces > 1;
  return (
    <div className="app-pair">
      <TextField
        name="count"
        label="Anzahl Geräte"
        inputMode="numeric"
        autoComplete="off"
        value={count}
        onChange={(event) => setCount(event.target.value)}
        state={state}
      />
      <div>
        <input type="hidden" name="proposedTag" value={nextTag ?? ''} />
        <TextField
          name="firstTag"
          label={isSeries ? 'Erste Geräte-ID' : 'Geräte-ID'}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={tag}
          onChange={(event) => setEdited({ proposal: nextTag, tag: event.target.value })}
          hint={
            !nextTag && !tag ? (
              <>
                Freiwillig. Haben Firma und{' '}
                <Link className="app-link" href="/lager/gewerke">
                  Gewerk
                </Link>{' '}
                ein Kürzel, steht hier die nächste freie ID.
              </>
            ) : !tag ? (
              `Leer nimmt CrewStage ${nextTag}.`
            ) : tag === nextTag ? (
              isSeries ? (
                `Nächste freie ID. Bei ${pieces} Geräten geht es bis ${tagAfter(nextTag, pieces - 1)}.`
              ) : (
                'Nächste freie ID. Du kannst sie ändern.'
              )
            ) : isSeries ? (
              'CrewStage zählt von hier an weiter. Die Nummer allein reicht auch.'
            ) : (
              'Die Nummer allein reicht auch.'
            )
          }
          state={state}
        />
      </div>
    </div>
  );
}

/** Weitere Angaben zu neuen Einzelgeräten. */
export function DeviceFields({
  showValue,
  today,
  state,
}: {
  showValue: boolean;
  today: string;
  state: FormState;
}) {
  return (
    <>
      <TextAreaField
        name="tags"
        label="Einzelne Geräte-IDs (freiwillig)"
        hint="Nur wenn die vorhandenen IDs nicht fortlaufend sind, eine pro Zeile. Dann bleibt der Vorschlag oben ohne Wirkung."
        autoComplete="off"
        spellCheck={false}
        state={state}
      />
      <TextAreaField
        name="serialNumbers"
        label="Seriennummern (freiwillig)"
        hint="Eine pro Zeile, in derselben Reihenfolge wie die IDs. Sind es mehr als die Anzahl, zählen die Zeilen."
        autoComplete="off"
        spellCheck={false}
        state={state}
      />
      <DateAndValue showValue={showValue} today={today} state={state} />
    </>
  );
}

export function DateAndValue({
  showValue,
  today,
  purchasedOn = '',
  purchaseValue = '',
  state,
}: {
  showValue: boolean;
  today: string;
  purchasedOn?: string;
  purchaseValue?: string;
  state: FormState;
}) {
  return (
    <div className="app-pair app-pair--even">
      <DateField
        name="purchasedOn"
        label="Kaufdatum"
        max={today}
        defaultValue={purchasedOn}
        state={state}
      />
      {showValue && (
        <TextField
          name="purchaseValue"
          label="Wert je Stück, netto"
          inputMode="decimal"
          placeholder="1.290,00"
          autoComplete="off"
          defaultValue={purchaseValue}
          state={state}
        />
      )}
    </div>
  );
}
