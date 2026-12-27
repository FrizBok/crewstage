import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { kindsFor } from '../../../../server/deadlines/kinds.ts';
import { deadlines } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { BackLink } from '../../lager/_teile/details.tsx';
import { createDeadline } from '../actions.ts';
import { DeadlineForm } from '../_teile/deadline-form.tsx';
import { canManageDeadline, targetFrom, targetHref } from '../_teile/links.ts';
import { PickTarget } from '../_teile/pick-target.tsx';

export const metadata: Metadata = { title: 'Frist anlegen' };

type Search = Record<string, string | string[] | undefined>;

export default async function NewDeadlinePage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission('deadlines:manage');
  const query = await searchParams;
  const target = targetFrom(query);
  if (target && !canManageDeadline(user, target.type)) notFound();
  if (!target) {
    return (
      <PickTarget
        user={user}
        search={typeof query.suche === 'string' ? query.suche : ''}
        path="/fristen/neu"
        title="Wofür ist die Frist?"
        hint="Für ein einzelnes Gerät oder eine Person legst du sie auf deren Seite an."
        back={{ href: '/fristen', label: 'Fristen' }}
      />
    );
  }

  const subject = await deadlines.subject(user, target);
  if (!subject) notFound();
  const { name, devices, vehicleKind } = subject;
  const all = kindsFor(target.type);
  const wanted = all.find((kind) => kind === query.art);
  return (
    <>
      <div className="app-head">
        <BackLink href={targetHref(target)}>{name}</BackLink>
        <h1 className="cs-title-1">Frist anlegen</h1>
        {devices > 0 && (
          <p className="cs-muted app-text">
            {devices === 1 ? 'Das Gerät bekommt sie' : `Jedes der ${devices} Geräte bekommt sie`},
            falls es sie noch nicht hat. Beim Erledigen kannst du alle zusammen abhaken.
          </p>
        )}
      </div>
      <DeadlineForm
        action={createDeadline.bind(null, target)}
        kinds={wanted ? [wanted, ...all.filter((kind) => kind !== wanted)] : all}
        vehicleKind={vehicleKind}
        title={typeof query.titel === 'string' ? query.titel : ''}
        submit="Frist anlegen"
        cancelHref={targetHref(target)}
      />
    </>
  );
}
