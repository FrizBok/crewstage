'use client';

import { TriangleAlert } from 'lucide-react';
import { useActionState } from 'react';
import { FormError, SubmitButton } from '../../../../../components/form.tsx';
import { formatDay } from '../../../../../server/dates.ts';
import type { ItemType } from '../../../../../server/orders/availability.ts';
import { type BookState, bookItem } from '../../actions.ts';

/** Bucht eine Stückzahl. Reicht der Bestand nicht, kommt erst die Meldung und dann „Trotzdem buchen“. */
export function BookForm({
  orderId,
  type,
  id,
  name,
  booked,
  free,
  capacity,
  today,
}: {
  orderId: string;
  type: ItemType;
  id: string;
  name: string;
  booked: number;
  /** Frei im Zeitraum, die eigene Buchung nicht abgezogen. */
  free: number;
  /** Einsatzbereiter Bestand, fehlt bei einem Case. */
  capacity?: number;
  today: string;
}) {
  const [state, action] = useActionState<BookState, FormData>(
    bookItem.bind(null, orderId, type, id),
    {},
  );
  const { short, values } = state;
  const error = state.errors?.quantity;
  const isCase = type === 'case';
  const available = Math.max(free, 0);
  return (
    <div className="app-book__side">
      <span
        className={`cs-small ${available === 0 && !(isCase && booked) ? 'app-warning' : 'cs-muted'}`}
      >
        {isCase
          ? booked
            ? 'Gebucht'
            : available
              ? 'Frei'
              : 'Schon vergeben'
          : `${available.toLocaleString('de-DE')} von ${capacity!.toLocaleString('de-DE')} frei`}
      </span>
      <form className="app-book__form" action={action} noValidate>
        {isCase ? (
          <input type="hidden" name="quantity" value={booked ? 0 : 1} />
        ) : (
          <input
            className="cs-input"
            name="quantity"
            inputMode="numeric"
            autoComplete="off"
            aria-label={`Stückzahl ${name}`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            placeholder="0"
            defaultValue={values?.quantity ?? (booked || '')}
          />
        )}
        <SubmitButton variant={booked && isCase ? 'quiet' : 'secondary'}>
          {isCase && booked ? 'Herunternehmen' : booked ? 'Ändern' : 'Buchen'}
        </SubmitButton>
      </form>
      {error && (
        <span className="cs-field__error" id={`${id}-error`}>
          <TriangleAlert className="cs-icon" aria-hidden />
          {error}
        </span>
      )}
      <FormError state={state} />
      <div role="alert" className="app-book__alert">
        {short && (
          <form className="cs-notice cs-notice--warning" action={action}>
            <TriangleAlert className="cs-icon" aria-hidden />
            <div className="cs-notice__text">
              {short.map((one) => (
                <p key={one.name}>
                  {one.name !== name && `${one.name}: `}Am {formatDay(one.day, today)}{' '}
                  {one.missing === 1 ? 'fehlt dann 1' : `fehlen dann ${one.missing}`}.
                </p>
              ))}
            </div>
            <input type="hidden" name="quantity" value={values?.quantity ?? ''} />
            <input type="hidden" name="confirmed" value="1" />
            <SubmitButton variant="secondary">Trotzdem buchen</SubmitButton>
          </form>
        )}
      </div>
    </div>
  );
}
