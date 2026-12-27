import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ConfirmButton } from '../../../../components/confirm.tsx';
import { deadlines } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { BackLink } from '../../lager/_teile/details.tsx';
import { removeDeadline, updateDeadline } from '../actions.ts';
import { DeadlineForm } from '../_teile/deadline-form.tsx';
import { canManageDeadline, targetHref } from '../_teile/links.ts';

export const metadata: Metadata = { title: 'Frist ändern' };

export default async function EditDeadlinePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('deadlines:manage');
  const { id } = await params;
  const found = await deadlines.get(user, id);
  if (!found || !canManageDeadline(user, found.deadline.type)) notFound();
  const { deadline, same } = found;
  const { label, name, detail, kind, title, dueOn, intervalMonths, remindDays, note } = deadline;
  const back = targetHref({ type: deadline.type, id: deadline.targetId });
  const groupSize = same.filter((one) => one.dueOn === dueOn).length;
  const stays = 'Bisherige Nachweise bleiben erhalten.';
  return (
    <>
      <div className="app-head">
        <BackLink href={back}>{name}</BackLink>
        <h1 className="cs-title-1">{label} ändern</h1>
        <p className="cs-muted">{[name, detail].filter(Boolean).join(', ')}</p>
      </div>
      <DeadlineForm
        action={updateDeadline.bind(null, id)}
        kinds={[kind]}
        deadline={{ title, dueOn, intervalMonths, remindDays, note }}
        groupSize={groupSize}
        submit="Speichern"
        cancelHref={back}
      />
      <section className="app-section">
        <div className="app-actions">
          <ConfirmButton
            label="Frist beenden"
            question={`${label} beenden?`}
            confirm="Beenden"
            action={removeDeadline.bind(null, id, false)}
          >
            {name}
            {detail && `, ${detail}`} steht danach nicht mehr in der Fristenliste. {stays}
          </ConfirmButton>
          {groupSize > 1 && (
            <ConfirmButton
              label={`Für alle ${groupSize} beenden`}
              question={`${label} bei ${groupSize} Geräten beenden?`}
              confirm="Beenden"
              action={removeDeadline.bind(null, id, true)}
            >
              Betrifft alle gleichen Geräte, die am selben Tag fällig sind. {stays}
            </ConfirmButton>
          )}
        </div>
      </section>
    </>
  );
}
