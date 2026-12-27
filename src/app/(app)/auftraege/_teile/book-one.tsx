'use client';

import { TriangleAlert } from 'lucide-react';
import { useActionState } from 'react';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { formatDay } from '../../../../server/dates.ts';
import { bookItem, type BookState } from '../actions.ts';

const texts = {
  vehicle: { add: 'Buchen', anyway: 'Trotzdem buchen', short: 'ist es nicht frei' },
  person: { add: 'Einplanen', anyway: 'Trotzdem einplanen', short: 'geht es nicht' },
};

/** Ein Fahrzeug oder eine Person. Ist es vergeben, kommt erst die Meldung und dann „Trotzdem“. */
export function BookOne({
  orderId,
  type,
  id,
  name,
  isBooked,
  today,
}: {
  orderId: string;
  type: keyof typeof texts;
  id: string;
  name: string;
  isBooked: boolean;
  today: string;
}) {
  const [state, action] = useActionState<BookState, FormData>(
    bookItem.bind(null, orderId, type, id),
    {},
  );
  const short = state.short?.find((one) => one.name === name);
  const text = texts[type];
  return (
    <>
      <form action={action}>
        <input type="hidden" name="quantity" value={isBooked ? 0 : 1} />
        <SubmitButton variant={isBooked ? 'quiet' : 'secondary'}>
          {isBooked ? 'Herunternehmen' : text.add}
        </SubmitButton>
      </form>
      <FormError state={state} />
      <div role="alert" className="app-book__alert">
        {short && !isBooked && (
          <form className="cs-notice cs-notice--warning" action={action}>
            <TriangleAlert className="cs-icon" aria-hidden />
            <p className="cs-notice__text">
              Am {formatDay(short.day, today)} {text.short}.
            </p>
            <input type="hidden" name="quantity" value="1" />
            <input type="hidden" name="confirmed" value="1" />
            <SubmitButton variant="secondary">{text.anyway}</SubmitButton>
          </form>
        )}
      </div>
    </>
  );
}
