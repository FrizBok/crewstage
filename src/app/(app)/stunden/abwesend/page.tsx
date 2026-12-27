import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import { can } from '../../../../server/permissions.ts';
import { absences, people } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { canDecideFor } from '../../../../server/staff/shared.ts';
import { today } from '../../../../server/today.ts';
import { AbsenceList } from '../_teile/absence-list.tsx';
import { HoursHeader } from '../_teile/header.tsx';
import { AbsenceForm } from './form.tsx';

export const metadata: Metadata = { title: 'Abwesenheiten' };

export default async function AbsencesPage({
  searchParams,
}: {
  searchParams: Promise<{ fuer?: string | string[] }>;
}) {
  const user = await requirePermission('hours:own');
  const seesAll = can(user.roles, 'hours:approve');
  const [own, all, staff] = await Promise.all([
    absences.of(user, user.id),
    seesAll ? absences.upcoming(user) : [],
    seesAll ? people.list(user) : [],
  ]);
  const choices = staff
    .filter((one) => one.active && canDecideFor(user, one.roles))
    .map(({ id, name }) => ({ id, name }));
  const { fuer } = await searchParams;
  const day = today();
  return (
    <>
      <HoursHeader user={user} />
      <div className="app-split">
        <div className="app-split__column">
          {seesAll && (
            <section className="app-section">
              <h2 className="cs-title-2">Alle, ab heute</h2>
              <AbsenceList absences={all} today={day} showName empty="Niemand ist abwesend." />
            </section>
          )}
          <section className="app-section">
            <div className="cs-bar app-full">
              <h2 className="cs-title-2">Meine</h2>
              {/* Am Handy steht das Formular erst unter der Liste. */}
              <a className="cs-button cs-button--secondary app-narrow" href="#eintragen">
                <Plus className="cs-icon" aria-hidden />
                Eintragen
              </a>
            </div>
            <AbsenceList
              absences={own}
              today={day}
              empty="Du hast noch nichts beantragt oder gemeldet."
            />
          </section>
        </div>
        <section className="app-section app-split__column" id="eintragen">
          <h2 className="cs-title-2">Urlaub beantragen oder krankmelden</h2>
          <AbsenceForm
            ownId={user.id}
            people={choices}
            initialId={choices.find((one) => one.id === fuer)?.id ?? user.id}
          />
        </section>
      </div>
    </>
  );
}
