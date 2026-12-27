import { FileText, Pencil, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, ConfirmButton } from '../../../../components/confirm.tsx';
import { ownershipLabels, vehicleKindLabels } from '../../../../server/audit-texts.ts';
import { entryPageSize } from '../../../../server/fleet/entries.ts';
import type { Vehicle } from '../../../../server/fleet/vehicles.ts';
import { can } from '../../../../server/permissions.ts';
import { audit, bookings, vehicleEntries, vehicles } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { today } from '../../../../server/today.ts';
import { DeadlineSection } from '../../fristen/_teile/deadline-section.tsx';
import { Bookings } from '../../lager/_teile/bookings.tsx';
import { BackLink, Condition, Facts, History } from '../../lager/_teile/details.tsx';
import { removeRegistration, removeVehicle, setVehicleCondition } from '../actions.ts';
import { Entries, YearCosts } from './entries.tsx';
import { EntryForm, RegistrationForm } from './forms.tsx';

export const metadata: Metadata = { title: 'Fahrzeug' };

const measures = ({ loadLengthCm, loadWidthCm, loadHeightCm }: Vehicle) =>
  [
    ['Länge', loadLengthCm],
    ['Breite', loadWidthCm],
    ['Höhe', loadHeightCm],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `${label} ${value} cm`)
    .join('\n');

export default async function VehiclePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ anzahl?: string | string[] }>;
}) {
  const user = await requirePermission('fleet:read');
  const { id } = await params;
  const limit = Math.min(Math.max(Number((await searchParams).anzahl) || 0, entryPageSize), 2000);
  const vehicle = await vehicles.get(user, id);
  if (!vehicle) notFound();
  const canManage = can(user.roles, 'fleet:manage');
  const showCosts = can(user.roles, 'fleet:costs');
  const [history, trips, book] = await Promise.all([
    audit.history(tenantOf(user), 'vehicles', id, []),
    bookings.ofItem(user, 'vehicle', id),
    showCosts ? vehicleEntries.list(user, id, limit) : null,
  ]);
  const { name, condition, registrationFileId } = vehicle;
  const day = today();
  return (
    <>
      <div className="app-head">
        <BackLink href="/fuhrpark">Fuhrpark</BackLink>
        <div className="cs-bar">
          <div className="app-title">
            <h1 className="cs-title-1">{name}</h1>
            <Condition value={condition} />
          </div>
          {canManage && (
            <Link className="cs-button cs-button--secondary" href={`/fuhrpark/${id}/bearbeiten`}>
              <Pencil className="cs-icon" aria-hidden />
              Bearbeiten
            </Link>
          )}
        </div>
      </div>

      <div className="app-split">
        <div className="app-split__column">
          <Facts
            items={[
              ['Kennzeichen', vehicle.licensePlate],
              ['Fahrzeugart', vehicleKindLabels[vehicle.kind]],
              [
                'Kilometerstand',
                book?.odometerKm && `${book.odometerKm.toLocaleString('de-DE')} km`,
              ],
              ['Nutzlast', vehicle.payloadKg && `${vehicle.payloadKg.toLocaleString('de-DE')} kg`],
              ['Laderaum', measures(vehicle)],
              ['Führerschein', vehicle.licenseClass && `Klasse ${vehicle.licenseClass}`],
              ['Gehört', ownershipLabels[vehicle.ownership]],
              ['Notiz', vehicle.note],
            ]}
          />
          {canManage && (
            <div className="app-actions">
              {condition === 'ok' ? (
                <ActionButton action={setVehicleCondition.bind(null, id, 'defective')}>
                  Als defekt markieren
                </ActionButton>
              ) : (
                <ActionButton action={setVehicleCondition.bind(null, id, 'ok')}>
                  {condition === 'retired' ? 'Wieder aufnehmen' : 'Wieder einsatzbereit'}
                </ActionButton>
              )}
            </div>
          )}
          {condition !== 'retired' && (
            <DeadlineSection user={user} target={{ type: 'vehicle', id }} today={day} />
          )}
          <section className="app-section">
            <h2 className="cs-title-2">Einsätze</h2>
            <Bookings bookings={trips} today={day} showAmount={false} />
          </section>
          {book && (
            <section className="app-section">
              <div className="cs-bar app-full">
                <h2 className="cs-title-2">Kilometer und Kosten</h2>
                {/* Am Handy steht das Formular erst unter der Liste. */}
                <a className="cs-button cs-button--secondary app-narrow" href="#eintragen">
                  <Plus className="cs-icon" aria-hidden />
                  Eintragen
                </a>
              </div>
              <Entries entries={book.entries} today={day} />
              {book.hasMore && (
                <Link
                  className="cs-button cs-button--secondary"
                  scroll={false}
                  href={{ query: { anzahl: limit + entryPageSize } }}
                >
                  Weitere anzeigen
                </Link>
              )}
            </section>
          )}
        </div>
        <div className="app-split__column">
          {book && (
            <section className="app-section" id="eintragen">
              <h2 className="cs-title-2">Eintragen</h2>
              <EntryForm vehicleId={id} today={day} />
            </section>
          )}
          {book && book.year.length > 0 && <YearCosts year={day.slice(0, 4)} costs={book.year} />}
          <section className="app-section">
            <h2 className="cs-title-2">Fahrzeugschein</h2>
            {registrationFileId ? (
              <a
                className="cs-button cs-button--secondary"
                href={`/api/datei/fahrzeugschein/${id}`}
                target="_blank"
                rel="noreferrer"
              >
                <FileText className="cs-icon" aria-hidden />
                Ansehen
              </a>
            ) : (
              <p className="cs-muted">Noch nicht hinterlegt.</p>
            )}
            {canManage && (
              <>
                <RegistrationForm id={id} hasFile={Boolean(registrationFileId)} />
                {registrationFileId && (
                  <ConfirmButton
                    label="Entfernen"
                    question="Fahrzeugschein entfernen?"
                    confirm="Entfernen"
                    action={removeRegistration.bind(null, id)}
                  >
                    Die Datei wird gelöscht. Das lässt sich nicht rückgängig machen.
                  </ConfirmButton>
                )}
              </>
            )}
          </section>
          <History entries={history} />
          {canManage && (
            <section className="app-section">
              <div className="app-actions">
                {condition !== 'retired' && (
                  <ConfirmButton
                    label="Ausmustern"
                    question={`${name} ausmustern?`}
                    confirm="Ausmustern"
                    action={setVehicleCondition.bind(null, id, 'retired')}
                  >
                    Es lässt sich nicht mehr buchen, und seine Fristen verschwinden aus der Liste.
                    Kosten und Verlauf bleiben erhalten, und du kannst es jederzeit wieder
                    aufnehmen.
                  </ConfirmButton>
                )}
                <ConfirmButton
                  label="Löschen"
                  question={`${name} löschen?`}
                  confirm="Löschen"
                  action={removeVehicle.bind(null, id)}
                >
                  Das lässt sich nicht rückgängig machen. Lösch nur, was versehentlich angelegt
                  wurde. Was es wirklich gab, musterst du aus.
                </ConfirmButton>
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
