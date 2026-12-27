import { ChevronRight, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can } from '../../../../server/permissions.ts';
import { articles, orders, repairEntries, repairs } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import type { Actor } from '../../../../server/stock/shared.ts';
import { deviceNumber } from '../../../../server/stock/tags.ts';
import { isRepairTarget, type RepairTarget } from '../../../../server/workshop/blocking.ts';
import { targetFrom, targetHref } from '../../fristen/_teile/links.ts';
import { PickTarget } from '../../fristen/_teile/pick-target.tsx';
import { BackLink, Condition } from '../../lager/_teile/details.tsx';
import { reportRepair } from '../actions.ts';
import { reportHref } from '../_teile/links.ts';
import { RepairForm } from '../_teile/repair-form.tsx';

export const metadata: Metadata = { title: 'Defekt melden' };

type Search = Record<string, string | string[] | undefined>;

const text = (value: string | string[] | undefined) => (typeof value === 'string' ? value : null);

export default async function ReportPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission('repairs:report');
  const query = await searchParams;
  const canRead = can(user.roles, 'repairs:read');
  const target = targetFrom(query);
  if (!target || !isRepairTarget(target)) {
    return (
      <PickTarget
        user={user}
        search={text(query.suche) ?? ''}
        path="/werkstatt/neu"
        title="Was ist kaputt?"
        hint="Am schnellsten geht es, wenn du das Etikett am Gerät scannst."
        back={
          canRead ? { href: '/werkstatt', label: 'Werkstatt' } : { href: '/lager', label: 'Lager' }
        }
      />
    );
  }

  const [subject, orderId, deadlineId] = [
    await repairs.subject(user, target),
    text(query.auftrag),
    text(query.frist),
  ];
  if (!subject) notFound();
  const order = orderId ? await orders.get(user, orderId) : null;
  if (orderId && !order) notFound();
  const { name, detail, isRetired, available } = { available: undefined, ...subject };
  if (available === null) {
    return (
      <PickDevice
        user={user}
        articleId={target.id}
        name={name}
        more={
          order
            ? { auftrag: order.id, ...(query.von === 'ruecknahme' && { von: query.von }) }
            : undefined
        }
      />
    );
  }

  const [dueTitle, workshops] = await Promise.all([
    deadlineId ? repairs.deadlineTitle(user, deadlineId, target) : null,
    canRead ? repairEntries.knownWorkshops(user) : undefined,
  ]);
  const isFailed = query.ergebnis === 'durchgefallen';
  // Eine anstehende Prüfung ist noch kein Defekt, eine nicht bestandene schon.
  const isPlanned = dueTitle !== null && !isFailed;
  const orderHref =
    order && `/auftraege/${order.id}${query.von === 'ruecknahme' ? '/ruecknahme' : ''}`;
  const back = orderHref ?? (dueTitle !== null ? '/werkstatt' : placeOf(user, target));
  return (
    <>
      <div className="app-head">
        <BackLink href={back}>
          {order ? order.name : dueTitle !== null ? 'Werkstatt' : name}
        </BackLink>
        <h1 className="cs-title-1">
          {isPlanned
            ? 'Werkstattauftrag anlegen'
            : target.type === 'vehicle'
              ? 'Schaden melden'
              : 'Defekt melden'}
        </h1>
        <p className="cs-muted app-text">
          {[name, detail].filter(Boolean).join(', ')}
          {order && `, Auftrag ${order.name}`}
        </p>
      </div>
      {isRetired ? (
        <div className="cs-notice cs-notice--warning">
          <TriangleAlert className="cs-icon" aria-hidden />
          <p className="cs-notice__text">
            Das ist ausgemustert. Nimm es zuerst wieder auf, bevor du etwas meldest.
          </p>
        </div>
      ) : (
        <RepairForm
          isNew
          action={reportRepair.bind(
            null,
            target,
            { orderId: order?.id ?? null, deadlineId: dueTitle === null ? null : deadlineId },
            // Wer Aufträge in der Werkstatt lesen darf, landet beim neuen, alle anderen, wo sie waren.
            orderHref ?? (canRead ? null : back),
          )}
          repair={{
            title: dueTitle && isFailed ? `${dueTitle} nicht bestanden` : (dueTitle ?? ''),
            description: '',
            blocksUse: !isPlanned,
            workshop: '',
          }}
          quantity={available === undefined ? undefined : { value: null, available }}
          workshops={workshops}
          submit={isPlanned ? 'Auftrag anlegen' : 'Melden'}
          cancelHref={back}
        />
      )}
    </>
  );
}

/** Die Seite des Teils, soweit die Rolle sie sehen darf. */
const placeOf = (user: Actor, target: RepairTarget) =>
  target.type === 'vehicle' && !can(user.roles, 'fleet:read') ? '/auftraege' : targetHref(target);

/** Bei Material mit Einzelgeräten: Welches ist es? */
async function PickDevice({
  user,
  articleId,
  name,
  more,
}: {
  user: Actor;
  articleId: string;
  name: string;
  /** Der Auftrag, bei dem es auffiel. */
  more?: Parameters<typeof reportHref>[1];
}) {
  const devices = (await articles.get(user, articleId))!.devices.filter(
    (one) => one.condition !== 'retired',
  );
  return (
    <>
      <div className="app-head">
        <BackLink href={`/lager/material/${articleId}`}>{name}</BackLink>
        <h1 className="cs-title-1">Welches Gerät ist kaputt?</h1>
      </div>
      {devices.length === 0 && <p className="cs-muted">Davon gibt es gerade kein Gerät.</p>}
      <ul className="app-full app-row-grid">
        {devices.map((one) => (
          <li key={one.id}>
            <Link
              className="cs-row app-row-link"
              href={reportHref({ type: 'device', id: one.id }, more)}
            >
              <div className="cs-row__text app-changes">
                <div className="cs-strong">{deviceNumber(one)}</div>
                {one.serialNumber && <div className="cs-small cs-muted">{one.serialNumber}</div>}
              </div>
              {one.condition !== 'ok' && <Condition value={one.condition} />}
              <ChevronRight className="cs-icon" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
