import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import { hours } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import { today } from '../../../server/today.ts';
import { addHours } from './actions.ts';
import { HoursForm } from './_teile/hours-form.tsx';
import { HoursHeader } from './_teile/header.tsx';
import { monthFrom, MonthNav } from './_teile/month-nav.tsx';
import { MonthTable } from './_teile/month-table.tsx';
import { MyClock } from './_teile/my-clock.tsx';
import { purposeOptions } from './_teile/purposes.ts';

export const metadata: Metadata = { title: 'Meine Stunden' };

export default async function MyHoursPage({
  searchParams,
}: {
  searchParams: Promise<{ monat?: string | string[] }>;
}) {
  const user = await requirePermission('hours:own');
  const day = today();
  const month = monthFrom((await searchParams).monat, day);
  const [own, purposes] = await Promise.all([
    hours.month(user, user.id, month),
    hours.purposes(user, day),
  ]);
  return (
    <>
      <HoursHeader user={user} />
      <MyClock user={user} today={day} />
      <div className="app-split">
        <section className="app-section app-split__column">
          <div className="cs-bar app-full">
            <MonthNav month={month} today={day} />
            {/* Am Handy steht das Formular erst unter der Liste. */}
            <a className="cs-button cs-button--secondary app-narrow" href="#nachtragen">
              <Plus className="cs-icon" aria-hidden />
              Nachtragen
            </a>
          </div>
          <MonthTable month={own!} today={day} />
        </section>
        <section className="app-section app-split__column" id="nachtragen">
          <h2 className="cs-title-2">Nachtragen</h2>
          <HoursForm
            action={addHours.bind(null, user.id)}
            values={{ day }}
            purposes={purposeOptions(purposes)}
            today={day}
            submit="Eintragen"
          />
        </section>
      </div>
    </>
  );
}
