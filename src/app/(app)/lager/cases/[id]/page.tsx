import { Printer } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, ConfirmButton } from '../../../../../components/confirm.tsx';
import { can } from '../../../../../server/permissions.ts';
import { articles, bookings, cases, locations } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { deviceNumber } from '../../../../../server/stock/tags.ts';
import { today } from '../../../../../server/today.ts';
import { Bookings } from '../../_teile/bookings.tsx';
import { BackLink, Condition, Facts, locationOptions } from '../../_teile/details.tsx';
import { removeCase, unpackDevice, unpackQuantity } from '../../actions.ts';
import { CaseForm } from '../form.tsx';
import { PackForms } from './forms.tsx';

export const metadata: Metadata = { title: 'Case' };

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('stock:read');
  const { id } = await params;
  const one = await cases.get(user, id);
  if (!one) notFound();
  const canManage = can(user.roles, 'stock:manage');
  const [quantityArticles, locationList] = canManage
    ? await Promise.all([articles.quantityOptions(user), locations.list(user)])
    : [[], []];
  const [order, orderList] = await Promise.all([
    bookings.whereabouts(user, 'case', id),
    bookings.ofItem(user, 'case', id),
  ]);
  const isEmpty = one.devices.length === 0 && one.items.length === 0;
  return (
    <>
      <div className="app-head">
        <BackLink href="/lager/cases">Cases</BackLink>
        <h1 className="cs-title-1">{one.name}</h1>
      </div>
      <div className={canManage ? 'app-split' : 'app-split__column'}>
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
              ['Lagerort', one.location ?? 'Noch keiner'],
              ['Notiz', one.note],
            ]}
          />
          <section className="app-section">
            <h2 className="cs-title-2">Inhalt</h2>
            {isEmpty && <p className="cs-muted">Das Case ist noch leer.</p>}
            <ul className="app-full app-row-grid">
              {one.devices.map((device) => (
                <li className="cs-row" key={device.id}>
                  <Link className="cs-row__text app-cell-link" href={`/lager/geraete/${device.id}`}>
                    <span className="cs-strong">{device.article}</span>
                    <span className="cs-small cs-muted app-changes">
                      {deviceNumber(device)}
                      {device.serialNumber && `, ${device.serialNumber}`}
                    </span>
                    {device.condition !== 'ok' && <Condition value={device.condition} />}
                  </Link>
                  {canManage && (
                    <ActionButton variant="quiet" action={unpackDevice.bind(null, id, device.id)}>
                      Herausnehmen
                    </ActionButton>
                  )}
                </li>
              ))}
              {one.items.map((item) => (
                <li className="cs-row" key={item.id}>
                  <Link
                    className="cs-row__text app-cell-link"
                    href={`/lager/material/${item.articleId}`}
                  >
                    <span className="cs-strong">{item.name}</span>
                    <span className="cs-small cs-muted">{item.quantity} Stück</span>
                  </Link>
                  {canManage && (
                    <ActionButton
                      variant="quiet"
                      action={unpackQuantity.bind(null, id, item.articleId)}
                    >
                      Herausnehmen
                    </ActionButton>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section className="app-section">
            <h2 className="cs-title-2">Aufträge</h2>
            <Bookings bookings={orderList} today={today()} />
          </section>
        </div>
        {canManage && (
          <div className="app-split__column">
            <PackForms id={id} articles={quantityArticles} />
            <section className="app-section">
              <h2 className="cs-title-2">Angaben</h2>
              <CaseForm
                id={id}
                values={{ name: one.name, note: one.note, locationId: one.locationId ?? '' }}
                locations={locationOptions(locationList)}
              />
            </section>
            <section className="app-section">
              <div className="app-actions">
                <Link className="cs-button cs-button--quiet" href={`/lager/etiketten?case=${id}`}>
                  <Printer className="cs-icon" aria-hidden />
                  Etikett drucken
                </Link>
                <ConfirmButton
                  label="Case löschen"
                  question={`${one.name} löschen?`}
                  confirm="Löschen"
                  action={removeCase.bind(null, id)}
                >
                  Der Inhalt bleibt im Bestand, liegt dann aber wieder einzeln im Lager.
                </ConfirmButton>
              </div>
            </section>
          </div>
        )}
      </div>
    </>
  );
}
