import { PackageCheck, Pencil, Plus, TriangleAlert, Truck, Undo2, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, ConfirmButton } from '../../../../components/confirm.tsx';
import { orderKindLabels } from '../../../../server/audit-texts.ts';
import { formatMoment } from '../../../../server/dates.ts';
import { mayHandle } from '../../../../server/documents/documents.ts';
import { documentKinds } from '../../../../server/documents/model.ts';
import { phaseOf } from '../../../../server/orders/orders.ts';
import { can } from '../../../../server/permissions.ts';
import { audit, company, documents, orders, repairs } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { today } from '../../../../server/today.ts';
import { BackLink, Facts, History } from '../../lager/_teile/details.tsx';
import { RepairList } from '../../werkstatt/_teile/repair-list.tsx';
import { CrewList } from '../_teile/crew-list.tsx';
import { LineTable } from '../_teile/line-table.tsx';
import { ShortageNotice } from '../_teile/shortage-notice.tsx';
import { PhaseStatus } from '../_teile/status.tsx';
import { VehicleList } from '../_teile/vehicle-list.tsx';
import { removeOrder, setOrderStatus } from '../actions.ts';
import { ConfirmOrder } from './confirm-order.tsx';
import { DocumentsSection } from './documents-section.tsx';

export const metadata: Metadata = { title: 'Auftrag' };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('orders:read');
  const { id } = await params;
  const order = await orders.get(user, id);
  if (!order) notFound();
  const [history, damage, { taxation }, papers] = await Promise.all([
    audit.history(tenantOf(user), 'orders', id, []),
    repairs.ofOrder(user, id),
    company.get(tenantOf(user)),
    documents.ofOrder(user, id),
  ]);

  const day = today();
  const canManage = can(user.roles, 'orders:manage');
  const canLoad = can(user.roles, 'orders:load');
  const { status, progress, customer, days, lines, vehicles, crew, shortages } = order;
  const phase = phaseOf(order, day);
  const kinds = documentKinds.filter((kind) => mayHandle(user, kind));
  const isEvent = order.kind === 'event';
  // Gescannt wird erst zurück, wenn alles draußen ist oder der letzte Tag da ist.
  const isReturning = order.hasLoaded && (progress.loaded >= progress.total || day >= order.endsOn);
  const isEditable = canManage && status !== 'cancelled';
  const bookLink = (look: 'primary' | 'secondary') => (
    <Link className={`cs-button cs-button--${look}`} href={`/auftraege/${id}/material`}>
      <Plus className="cs-icon" aria-hidden />
      Material buchen
    </Link>
  );
  return (
    <>
      <div className="app-head">
        <BackLink href="/auftraege">Aufträge</BackLink>
        <div className="cs-bar">
          <div className="app-title">
            <h1 className="cs-title-1">{order.name}</h1>
            <PhaseStatus phase={phase} />
          </div>
          <div className="cs-bar__group">
            {canManage && (
              <Link className="cs-button cs-button--secondary" href={`/auftraege/${id}/bearbeiten`}>
                <Pencil className="cs-icon" aria-hidden />
                Bearbeiten
              </Link>
            )}
            {isEditable &&
              status === 'tentative' &&
              lines.length + vehicles.length + crew.length > 0 && (
                <ConfirmOrder id={id} isShort={shortages.length > 0} />
              )}
            {status === 'confirmed' &&
              lines.length > 0 &&
              phase !== 'back' &&
              (isReturning ? (
                <Link className="cs-button cs-button--primary" href={`/auftraege/${id}/ruecknahme`}>
                  <Undo2 className="cs-icon" aria-hidden />
                  {canLoad ? 'Zurücknehmen' : 'Rücknahme ansehen'}
                </Link>
              ) : (
                <Link className="cs-button cs-button--primary" href={`/auftraege/${id}/packliste`}>
                  <PackageCheck className="cs-icon" aria-hidden />
                  {canLoad ? 'Laden' : 'Packliste'}
                </Link>
              ))}
          </div>
        </div>
      </div>

      {phase === 'overdue' && (
        <div className="cs-notice cs-notice--danger">
          <TriangleAlert className="cs-icon" aria-hidden />
          <p className="cs-notice__text cs-strong">
            {progress.open === 1
              ? '1 Teil ist noch nicht zurück'
              : `${progress.open} Teile sind noch nicht zurück`}
          </p>
        </div>
      )}
      <ShortageNotice shortages={shortages} today={day} />

      <div className="app-split">
        <div className="app-split__column">
          <section className="app-section">
            <div className="cs-bar app-full">
              <h2 className="cs-title-2">Material</h2>
              {isEditable && lines.length > 0 && bookLink('secondary')}
            </div>
            {lines.length > 0 ? (
              <LineTable
                lines={lines}
                days={days}
                shortages={shortages}
                showPrices={can(user.roles, 'prices:manage')}
                taxation={taxation}
              />
            ) : (
              <>
                <p className="cs-muted">Noch ist nichts gebucht.</p>
                {isEditable && bookLink('primary')}
              </>
            )}
            {order.hasLoaded && (
              <div className="app-actions">
                <Link className="cs-button cs-button--quiet" href={`/auftraege/${id}/packliste`}>
                  Packliste
                </Link>
                <Link className="cs-button cs-button--quiet" href={`/auftraege/${id}/ruecknahme`}>
                  Rücknahme
                </Link>
              </div>
            )}
          </section>
          {(isEditable || vehicles.length > 0) && (
            <section className="app-section">
              <div className="cs-bar app-full">
                <h2 className="cs-title-2">Fahrzeuge</h2>
                {isEditable && (
                  <Link
                    className="cs-button cs-button--secondary"
                    href={`/auftraege/${id}/fahrzeuge`}
                  >
                    <Truck className="cs-icon" aria-hidden />
                    {vehicles.length > 0 ? 'Fahrzeuge ändern' : 'Fahrzeug buchen'}
                  </Link>
                )}
              </div>
              {vehicles.length > 0 ? (
                <VehicleList
                  vehicles={vehicles}
                  shortages={shortages}
                  today={day}
                  orderId={id}
                  canOpen={can(user.roles, 'fleet:read')}
                  canPlan={canManage}
                />
              ) : (
                <p className="cs-muted">Noch keins gebucht.</p>
              )}
            </section>
          )}
          {(isEditable || crew.length > 0) && (
            <section className="app-section">
              <div className="cs-bar app-full">
                <h2 className="cs-title-2">Personal</h2>
                {isEditable && (
                  <Link
                    className="cs-button cs-button--secondary"
                    href={`/auftraege/${id}/personal`}
                  >
                    <Users className="cs-icon" aria-hidden />
                    {crew.length > 0 ? 'Personal ändern' : 'Personal einplanen'}
                  </Link>
                )}
              </div>
              {crew.length > 0 ? (
                <CrewList
                  crew={crew}
                  shortages={shortages}
                  canOpen={can(user.roles, 'staff:read')}
                />
              ) : (
                <p className="cs-muted">Noch niemand eingeplant.</p>
              )}
            </section>
          )}
          {damage.length > 0 && (
            <section className="app-section">
              <h2 className="cs-title-2">Schäden</h2>
              <RepairList
                repairs={damage}
                today={day}
                canOpen={can(user.roles, 'repairs:read')}
                showTarget
              />
            </section>
          )}
        </div>
        <div className="app-split__column">
          <section className="app-section">
            <h2 className="cs-title-2">Angaben</h2>
            <Facts
              items={[
                [
                  isEvent ? 'Abfahrt' : 'Abholung',
                  formatMoment(order.startsOn, order.startsAt, day),
                ],
                [isEvent ? 'Rückkehr' : 'Rückgabe', formatMoment(order.endsOn, order.endsAt, day)],
                ['Dauer', days === 1 ? '1 Tag' : `${days} Tage`],
                ['Ort', order.place],
                [
                  'Kunde',
                  customer &&
                    (can(user.roles, 'customers:manage') ? (
                      <Link className="app-link" href={`/auftraege/kunden/${customer.id}`}>
                        {customer.name}
                      </Link>
                    ) : (
                      customer.name
                    )),
                ],
                ['Ansprechpartner', customer?.contact],
                [
                  'Telefon',
                  customer?.phone && (
                    <a className="app-link" href={`tel:${customer.phone.replace(/[^\d+]/g, '')}`}>
                      {customer.phone}
                    </a>
                  ),
                ],
                ['Art', orderKindLabels[order.kind]],
                ['Nummer', order.number],
                ['Notiz', order.note],
              ]}
            />
          </section>
          {(papers.length > 0 || (kinds.length > 0 && status !== 'cancelled')) && (
            <DocumentsSection
              orderId={id}
              documents={papers}
              kinds={status === 'cancelled' ? [] : kinds}
            />
          )}
          <History entries={history} />
          {canManage && (
            <section className="app-section">
              <div className="app-actions">
                {status === 'cancelled' && (
                  <ActionButton action={setOrderStatus.bind(null, id, 'tentative')}>
                    Wieder aufnehmen
                  </ActionButton>
                )}
                {status === 'confirmed' && !order.hasLoaded && (
                  <ActionButton variant="quiet" action={setOrderStatus.bind(null, id, 'tentative')}>
                    Nur vormerken
                  </ActionButton>
                )}
                {status !== 'cancelled' && !order.hasOpen && (
                  <ConfirmButton
                    label="Absagen"
                    question={`${order.name} absagen?`}
                    confirm="Absagen"
                    action={setOrderStatus.bind(null, id, 'cancelled')}
                  >
                    Material, Fahrzeuge und Personal werden sofort wieder frei. Du findest den
                    Auftrag unter „Abgesagt“ und kannst ihn wieder aufnehmen.
                  </ConfirmButton>
                )}
                {!order.hasLoaded && (
                  <ConfirmButton
                    label="Löschen"
                    question={`${order.name} löschen?`}
                    confirm="Löschen"
                    action={removeOrder.bind(null, id)}
                  >
                    Das lässt sich nicht rückgängig machen. Lösch nur, was versehentlich angelegt
                    wurde.
                  </ConfirmButton>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
