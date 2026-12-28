'use client';

import {
  DateField,
  SelectField,
  TextAreaField,
  TextField,
} from '../../../../components/fields.tsx';
import type { FormState } from '../../../../server/form.ts';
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
}: {
  article?: ArticleValues;
  isQuantity: boolean;
  categories: Option[];
  locations: Option[];
  state: FormState;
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
        state={state}
      />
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

/** Stückzahl und Angaben zu neuen Einzelgeräten. */
export function DeviceFields({
  nextTag,
  showValue,
  today,
  state,
}: {
  /** Die ID, die das nächste Gerät bekäme, wenn sie schon feststeht. */
  nextTag?: string | null;
  showValue: boolean;
  today: string;
  state: FormState;
}) {
  return (
    <>
      <TextField
        name="firstTag"
        label="Erste Geräte-ID (freiwillig)"
        placeholder={nextTag ?? 'ABC-K-00001'}
        hint={
          nextTag
            ? `CrewStage zählt von hier an so weit, wie du Geräte anlegst. Die Nummer allein reicht auch. Leer geht es mit ${nextTag} weiter.`
            : 'CrewStage zählt von hier an so weit, wie du Geräte anlegst. Leer geht es nach der höchsten ID im Gewerk weiter, wenn Firma und Gewerk ein Kürzel haben.'
        }
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        state={state}
      />
      <TextAreaField
        name="tags"
        label="Einzelne Geräte-IDs (freiwillig)"
        hint="Nur wenn die vorhandenen IDs nicht fortlaufend sind, eine pro Zeile."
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
