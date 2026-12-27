import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ActionButton, ConfirmButton } from '../../../../../components/confirm.tsx';
import { formatShortDay } from '../../../../../server/dates.ts';
import { hours } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { today } from '../../../../../server/today.ts';
import { BackLink, Facts } from '../../../lager/_teile/details.tsx';
import { formatMinutes } from '../../../werkstatt/_teile/amounts.ts';
import { removeHours, updateHours, withdrawApproval } from '../../actions.ts';
import { breakOf, spanOf } from '../../_teile/entry-text.tsx';
import { HoursForm } from '../../_teile/hours-form.tsx';
import { purposeOptions, purposeValue } from '../../_teile/purposes.ts';

export const metadata: Metadata = { title: 'Stunden ändern' };

export default async function HoursEntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ von?: string | string[] }>;
}) {
  const user = await requirePermission('hours:own');
  const { id } = await params;
  const entry = await hours.get(user, id);
  if (!entry) notFound();
  const day = today();
  const isOwn = entry.userId === user.id;
  const month = `?monat=${entry.day.slice(0, 7)}`;
  const back =
    (await searchParams).von === 'freigeben'
      ? '/stunden/freigeben'
      : isOwn
        ? `/stunden${month}`
        : `/stunden/person/${entry.userId}${month}`;
  return (
    <>
      <div className="app-head">
        <BackLink href={back}>{back === '/stunden/freigeben' ? 'Freigeben' : 'Stunden'}</BackLink>
        <h1 className="cs-title-1">{formatShortDay(entry.day, day)}</h1>
        {!isOwn && <p className="cs-muted">{entry.name}</p>}
      </div>
      {entry.canEdit ? (
        <>
          <HoursForm
            action={updateHours.bind(null, id, back)}
            values={{
              day: entry.day,
              start: entry.start,
              // Wer den Feierabend in der Pause vergessen hat, war meist mit deren Beginn fertig.
              end: entry.end || (entry.isForgotten ? entry.pausedSince : ''),
              breakMinutes: String(entry.breakMinutes),
              purpose: purposeValue(entry.purpose),
              note: entry.note,
            }}
            purposes={purposeOptions(await hours.purposes(user, entry.day), entry.purpose)}
            today={day}
            isRunning={entry.isRunning && !entry.isForgotten}
            submit="Speichern"
            cancelHref={back}
          />
          <section className="app-section">
            <ConfirmButton
              label="Löschen"
              question="Eintrag löschen?"
              confirm="Löschen"
              action={removeHours.bind(null, id, back)}
            >
              Das lässt sich nicht rückgängig machen.
            </ConfirmButton>
          </section>
        </>
      ) : (
        <>
          <Facts
            items={[
              ['Zeit', spanOf(entry)],
              ['Pause', breakOf(entry)],
              ['Stunden', formatMinutes(entry.minutes)],
              ['Wofür', entry.purpose?.name],
              ['Notiz', entry.note],
              ['Freigegeben von', entry.approvedBy],
            ]}
          />
          {entry.approvedBy && entry.canDecide && (
            <ActionButton action={withdrawApproval.bind(null, id)}>
              Freigabe zurücknehmen
            </ActionButton>
          )}
          {entry.approvedBy && !entry.canDecide && (
            <p className="cs-muted app-text">
              Freigegebene Stunden sind gesperrt. Stimmt etwas nicht, nimmt{' '}
              {isOwn && user.roles.includes('buero') ? 'der Chef' : 'das Büro'} die Freigabe zurück.
            </p>
          )}
        </>
      )}
    </>
  );
}
