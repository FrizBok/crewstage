import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { formatMonth } from '../../../../../server/dates.ts';
import { hours } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { today } from '../../../../../server/today.ts';
import { PrintButton } from '../../../auftraege/_teile/print-button.tsx';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { addHours } from '../../actions.ts';
import { HoursForm } from '../../_teile/hours-form.tsx';
import { monthFrom, MonthNav } from '../../_teile/month-nav.tsx';
import { MonthTable } from '../../_teile/month-table.tsx';
import { purposeOptions } from '../../_teile/purposes.ts';

export const metadata: Metadata = { title: 'Stunden' };

export default async function PersonHoursPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ monat?: string | string[] }>;
}) {
  const user = await requirePermission('hours:approve');
  const { id } = await params;
  const day = today();
  const month = monthFrom((await searchParams).monat, day);
  const found = await hours.month(user, id, month);
  if (!found) notFound();
  const canEnter = found.canDecide || id === user.id;
  return (
    <>
      <div className="app-head">
        <BackLink href={`/stunden/uebersicht?monat=${month}`}>Übersicht</BackLink>
        <div className="cs-bar">
          <h1 className="cs-title-1">
            {found.person.name}
            <span className="app-print">Stunden {formatMonth(month)}</span>
          </h1>
          <PrintButton />
        </div>
      </div>
      <div className={canEnter ? 'app-split' : 'app-split__column'}>
        <section className="app-section app-split__column">
          <div className="app-noprint">
            <MonthNav month={month} today={day} />
          </div>
          <MonthTable month={found} today={day} />
        </section>
        {canEnter && (
          <section className="app-section app-split__column app-noprint">
            <h2 className="cs-title-2">Nachtragen</h2>
            <HoursForm
              action={addHours.bind(null, id)}
              values={{ day }}
              purposes={purposeOptions(await hours.purposes(user, day))}
              today={day}
              submit="Eintragen"
            />
          </section>
        )}
      </div>
    </>
  );
}
