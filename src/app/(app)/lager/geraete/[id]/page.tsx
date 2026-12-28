import { Printer } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ActionButton, ConfirmButton } from '../../../../../components/confirm.tsx';
import { deadlineKinds } from '../../../../../server/deadlines/kinds.ts';
import { can } from '../../../../../server/permissions.ts';
import { audit, bookings, deadlines, devices, locations } from '../../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../../server/session.ts';
import { euroInput, formatEuro } from '../../../../../server/stock/amounts.ts';
import { deviceNumber } from '../../../../../server/stock/tags.ts';
import { today } from '../../../../../server/today.ts';
import { DeadlineSection } from '../../../fristen/_teile/deadline-section.tsx';
import { DueDate } from '../../../fristen/_teile/due-date.tsx';
import { RepairSection } from '../../../werkstatt/_teile/repair-section.tsx';
import { BackLink, Condition, Facts, History, locationOptions } from '../../_teile/details.tsx';
import { reinstateDevice, removeDevice, retireDevice } from '../../actions.ts';
import { DeviceForm } from './form.tsx';

export const metadata: Metadata = { title: 'Gerät' };

export default async function DevicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('stock:read');
  const { id } = await params;
  const device = await devices.get(user, id);
  if (!device) notFound();

  const canManage = can(user.roles, 'stock:manage');
  const showValue = can(user.roles, 'purchase:manage');
  const showDeadlines = can(user.roles, 'deadlines:read');
  const [history, locationList, order, nextTag, mine] = await Promise.all([
    audit.history(tenantOf(user), 'devices', id, showValue ? [] : ['purchase_value_cents']),
    canManage ? locations.list(user) : [],
    bookings.whereabouts(user, 'device', id),
    canManage ? devices.nextTag(user, device.article.id) : null,
    // Wer die Fristen nicht sieht, soll trotzdem wissen, ob er das Gerät benutzen darf.
    showDeadlines ? null : deadlines.ofTarget(user, { type: 'device', id }),
  ]);
  const { article, condition } = device;
  const name = `${article.name}, ${deviceNumber(device)}`;
  return (
    <>
      <div className="app-head">
        <BackLink href={`/lager/material/${article.id}`}>{article.name}</BackLink>
        <div className="cs-bar">
          <h1 className="cs-title-1">{name}</h1>
          <Condition value={condition} />
        </div>
      </div>

      <div className="app-split">
        <div className="app-split__column">
          <Facts
            items={[
              [
                'Unterwegs auf',
                order?.canOpen ? (
                  <Link className="app-link" href={`/auftraege/${order.id}`}>
                    {order.name}
                  </Link>
                ) : (
                  order?.name
                ),
              ],
              [
                order ? 'Gehört hierhin' : 'Liegt hier',
                device.place ?? 'Kein Lagerort eingetragen',
              ],
              [
                'Steckt in',
                device.case && (
                  <Link className="app-link" href={`/lager/cases/${device.case.id}`}>
                    {device.case.name}
                  </Link>
                ),
              ],
              ...(mine?.open ?? [])
                .filter((one) => deadlineKinds[one.kind].isInspection)
                .map((one): [string, ReactNode] => [
                  `${one.label} gültig bis`,
                  <DueDate key={one.id} deadline={one} today={today()} />,
                ]),
              ['Seriennummer', device.serialNumber],
              ['Gekauft am', device.purchasedOn?.split('-').reverse().join('.')],
              [
                'Anschaffungswert, netto',
                device.purchaseValueCents !== null && formatEuro(device.purchaseValueCents),
              ],
              ['Notiz', device.note],
            ]}
          />

          {canManage && (
            <div className="app-actions">
              {condition === 'retired' && (
                <ActionButton action={reinstateDevice.bind(null, id)}>
                  Wieder aufnehmen
                </ActionButton>
              )}
              <Link className="cs-button cs-button--quiet" href={`/lager/etiketten?geraet=${id}`}>
                <Printer className="cs-icon" aria-hidden />
                Etikett drucken
              </Link>
              {condition !== 'retired' && (
                <ConfirmButton
                  label="Ausmustern"
                  question={`${name} ausmustern?`}
                  confirm="Ausmustern"
                  action={retireDevice.bind(null, id)}
                >
                  Das Gerät zählt nicht mehr zum Bestand{device.case && ' und verlässt sein Case'}.
                  Der Verlauf bleibt erhalten, und du kannst es jederzeit wieder aufnehmen.
                  {condition === 'ok' &&
                    device.article.missing > 0 &&
                    ' Davon wird gerade ein Stück vermisst. CrewStage nimmt an, dass es dieses ist.'}
                </ConfirmButton>
              )}
            </div>
          )}
          <RepairSection
            user={user}
            target={{ type: 'device', id }}
            today={today()}
            canReport={condition !== 'retired'}
          />
          {condition !== 'retired' && (
            <DeadlineSection user={user} target={{ type: 'device', id }} today={today()} />
          )}
          {canManage && (
            <section className="app-section">
              <h2 className="cs-title-2">Angaben</h2>
              <DeviceForm
                id={id}
                device={{
                  tag: device.tag,
                  serialNumber: device.serialNumber,
                  locationId: device.locationId ?? '',
                  purchasedOn: device.purchasedOn ?? '',
                  purchaseValue: euroInput(device.purchaseValueCents),
                  note: device.note,
                }}
                nextTag={nextTag}
                locations={locationOptions(locationList)}
                showValue={showValue}
                today={today()}
              />
            </section>
          )}
        </div>
        <div className="app-split__column">
          <History entries={history} />

          {canManage && (
            <section className="app-section">
              <ConfirmButton
                label="Gerät löschen"
                question={`${name} löschen?`}
                confirm="Löschen"
                action={removeDevice.bind(null, id, article.id)}
              >
                Das lässt sich nicht rückgängig machen. Lösch nur, was versehentlich angelegt wurde.
                Was es wirklich gab, musterst du aus.
              </ConfirmButton>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
