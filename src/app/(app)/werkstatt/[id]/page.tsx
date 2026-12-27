import { Check, Pencil, Plus, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, ConfirmButton } from '../../../../components/confirm.tsx';
import { formatDay } from '../../../../server/dates.ts';
import { can } from '../../../../server/permissions.ts';
import { audit, repairEntries, repairs } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import { today } from '../../../../server/today.ts';
import { openStatuses } from '../../../../server/workshop/repairs.ts';
import { targetHref } from '../../fristen/_teile/links.ts';
import { BackLink, Facts, History } from '../../lager/_teile/details.tsx';
import { formatMinutes } from '../_teile/amounts.ts';
import { repairPhotoHref } from '../_teile/links.ts';
import { Blocked, RepairState } from '../_teile/status.tsx';
import {
  releaseRepair,
  removeRepair,
  removeRepairPhoto,
  reopenRepair,
  scrapRepair,
} from '../actions.ts';
import { RepairEntries, WorkedHours } from './entries.tsx';
import { RepairEntryForm, RepairPhotoForm, StatusForm } from './forms.tsx';

export const metadata: Metadata = { title: 'Werkstattauftrag' };

export default async function RepairPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('repairs:read');
  const { id } = await params;
  const repair = await repairs.get(user, id);
  if (!repair) notFound();
  const [entries, worked, history] = await Promise.all([
    repairEntries.list(user, id),
    repairEntries.workedOn(user, id),
    audit.history(tenantOf(user), 'repairs', id, []),
  ]);
  const day = today();
  const canManage = can(user.roles, 'repairs:manage');
  const canEnter = can(user.roles, 'repairs:costs');
  const { title, name, detail, target, status, closedOn, deadline, order } = repair;
  const isOpen = !closedOn;
  const whole = [name, detail].filter(Boolean).join(', ');
  const isQuantity = target.type === 'article';
  return (
    <>
      <div className="app-head">
        <BackLink href="/werkstatt">Werkstatt</BackLink>
        <div className="cs-bar">
          <div className="app-title">
            <h1 className="cs-title-1">{title}</h1>
            <Link className="app-link" href={targetHref(target)}>
              {whole}
            </Link>
          </div>
          <div className="cs-bar__group">
            {canManage && (
              <Link className="cs-button cs-button--secondary" href={`/werkstatt/${id}/bearbeiten`}>
                <Pencil className="cs-icon" aria-hidden />
                Bearbeiten
              </Link>
            )}
            {canManage && isOpen && (
              <ActionButton variant="primary" action={releaseRepair.bind(null, id)}>
                <Check className="cs-icon" aria-hidden />
                Freigeben
              </ActionButton>
            )}
          </div>
        </div>
      </div>

      {deadline && closedOn && deadline.state !== 'ok' && (
        <div className="cs-notice cs-notice--warning">
          <TriangleAlert className="cs-icon" aria-hidden />
          <p className="cs-notice__text">{deadline.label} ist noch nicht abgehakt.</p>
          {can(user.roles, 'deadlines:manage') && (
            <Link
              className="cs-button cs-button--secondary"
              href={`/fristen/${deadline.id}/erledigen`}
            >
              Abhaken
            </Link>
          )}
        </div>
      )}

      <div className="app-split">
        <div className="app-split__column">
          <section className="app-section">
            <div className="app-actions">
              {(!isOpen || !canManage) && <RepairState status={status} />}
              <Blocked repair={repair} />
            </div>
            {isOpen && canManage && <StatusForm id={id} status={status} statuses={openStatuses} />}
            {status === 'released' && canManage && (
              <ActionButton action={reopenRepair.bind(null, id)}>Wieder öffnen</ActionButton>
            )}
          </section>
          <section className="app-section">
            <h2 className="cs-title-2">Angaben</h2>
            {repair.description && <p className="app-description">{repair.description}</p>}
            <div className="app-overview app-full">
              {(repair.photoFileId || canManage) && (
                <div className="app-photo">
                  {repair.photoFileId && (
                    <a href={repairPhotoHref(repair)} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element -- hinter der Anmeldung, nicht optimierbar */}
                      <img src={repairPhotoHref(repair)} alt={`Foto: ${title}`} />
                    </a>
                  )}
                  {canManage && (
                    <div className="app-actions">
                      <RepairPhotoForm id={id} hasPhoto={Boolean(repair.photoFileId)} />
                      {repair.photoFileId && (
                        <ActionButton variant="quiet" action={removeRepairPhoto.bind(null, id)}>
                          Foto entfernen
                        </ActionButton>
                      )}
                    </div>
                  )}
                </div>
              )}
              <Facts
                items={[
                  ['Werkstatt', repair.workshop || 'Im eigenen Haus'],
                  [
                    'Gemeldet',
                    [formatDay(repair.reportedOn, day), repair.reporter]
                      .filter(Boolean)
                      .join(' von '),
                  ],
                  [
                    'Passiert bei',
                    order && (
                      <Link className="app-link" href={`/auftraege/${order.id}`}>
                        {order.name}
                      </Link>
                    ),
                  ],
                  ['Prüfung', deadline?.label],
                  ['Abgeschlossen', closedOn && formatDay(closedOn, day)],
                  ['Nummer', repair.number],
                ]}
              />
            </div>
          </section>
          <section className="app-section">
            <div className="cs-bar app-full">
              <h2 className="cs-title-2">Zeiten und Kosten</h2>
              {canEnter && (
                // Am Handy steht das Formular erst unter der Liste.
                <a className="cs-button cs-button--secondary app-narrow" href="#eintragen">
                  <Plus className="cs-icon" aria-hidden />
                  Eintragen
                </a>
              )}
            </div>
            {entries.length + worked.length > 0 && (
              <p>
                <span className="cs-figure">{formatEuro(repair.costCents ?? 0)}</span>
                {repair.minutes ? ` und ${formatMinutes(repair.minutes)} Arbeit` : ''}
              </p>
            )}
            {(entries.length > 0 || worked.length === 0) && (
              <RepairEntries entries={entries} today={day} />
            )}
            <WorkedHours hours={worked} today={day} />
          </section>
        </div>
        <div className="app-split__column">
          {canEnter && (
            <section className="app-section" id="eintragen">
              <h2 className="cs-title-2">Eintragen</h2>
              <RepairEntryForm repairId={id} isExternal={Boolean(repair.workshop)} today={day} />
            </section>
          )}
          <History entries={history} />
          {canManage && status !== 'scrapped' && (
            <section className="app-section">
              <div className="app-actions">
                {isOpen && (
                  <ConfirmButton
                    label="Nicht zu retten"
                    question={`${whole} ausmustern?`}
                    confirm="Ausmustern"
                    action={scrapRepair.bind(null, id)}
                  >
                    {isQuantity
                      ? `${detail} werden vom Bestand abgezogen, und der Auftrag ist abgeschlossen.`
                      : 'Es zählt nicht mehr zum Bestand, und der Auftrag ist abgeschlossen. Du kannst es jederzeit wieder aufnehmen.'}
                  </ConfirmButton>
                )}
                {entries.length + worked.length === 0 && (
                  <ConfirmButton
                    label="Löschen"
                    question={`${title} löschen?`}
                    confirm="Löschen"
                    action={removeRepair.bind(null, id)}
                  >
                    Das lässt sich nicht rückgängig machen. Lösch nur, was versehentlich gemeldet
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
