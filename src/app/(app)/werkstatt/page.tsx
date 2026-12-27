import { Check, Plus, Wrench } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../../components/logo.tsx';
import { UrlFilter } from '../../../components/url-filter.tsx';
import type { DueWork as DueWorkGroup } from '../../../server/deadlines/deadlines.ts';
import { can } from '../../../server/permissions.ts';
import { deadlines, repairs } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import { today } from '../../../server/today.ts';
import { repairPageSize } from '../../../server/workshop/repairs.ts';
import { checkHref, groupDetail } from '../fristen/_teile/deadline-table.tsx';
import { DueDate } from '../fristen/_teile/due-date.tsx';
import { reportHref } from './_teile/links.ts';
import { RepairTable } from './_teile/repair-table.tsx';

export const metadata: Metadata = { title: 'Werkstatt' };

const areas = { fahrzeuge: 'vehicle', material: 'stock' } as const;

type Search = Partial<Record<'suche' | 'bereich' | 'zeigen' | 'anzahl', string | string[]>>;

export default async function WorkshopPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission('repairs:read');
  const query = await searchParams;
  const search = typeof query.suche === 'string' ? query.suche : '';
  const area = query.bereich === 'fahrzeuge' || query.bereich === 'material' ? query.bereich : null;
  const only = area ? areas[area] : undefined;
  const isClosed = query.zeigen === 'abgeschlossen';
  const limit = Math.min(Math.max(Number(query.anzahl) || 0, repairPageSize), 5000);
  const canManage = can(user.roles, 'repairs:manage');
  const [{ repairs: list, hasMore }, counts, due] = await Promise.all([
    repairs.list(user, { view: isClosed ? 'closed' : 'open', search, only, limit }),
    repairs.counts(user),
    // Bei einer Suche geht es um einen bestimmten Auftrag.
    isClosed || search ? [] : deadlines.dueWork(user, only),
  ]);
  const day = today();
  const report = (
    <Link className="cs-button cs-button--primary" href="/werkstatt/neu">
      <Plus className="cs-icon" aria-hidden />
      Defekt melden
    </Link>
  );
  if (counts.open + counts.closed + due.length === 0 && !search && !area) {
    return (
      <>
        <h1 className="cs-title-1">Werkstatt</h1>
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Nichts zu reparieren</h2>
          <p className="cs-muted">
            Ist etwas kaputt, melde es hier oder scan das Etikett am Gerät. Bis zur Freigabe zählt
            es dann nicht als frei.
          </p>
          {report}
        </div>
      </>
    );
  }
  return (
    <>
      <div className="cs-bar">
        <h1 className="cs-title-1">Werkstatt</h1>
        {report}
      </div>
      <UrlFilter
        search={{
          label: 'Werkstattaufträge suchen',
          placeholder: 'Fahrzeug, Material, Geräte-ID, Defekt',
        }}
        choice={{
          param: 'bereich',
          label: 'Nach Bereich filtern',
          options: [
            { value: '', label: 'Alles' },
            { value: 'fahrzeuge', label: 'Fahrzeuge' },
            { value: 'material', label: 'Material' },
          ],
        }}
      />
      <div className={due.length > 0 ? 'app-split' : 'app-split__column'}>
        <div className="app-split__column">
          <section className="app-section">
            <h2 className="cs-title-2">{isClosed ? 'Abgeschlossen' : 'Offen'}</h2>
            {list.length > 0 ? (
              <RepairTable repairs={list} today={day} />
            ) : search ? (
              <p className="cs-muted">Kein Werkstattauftrag zu „{search}“ gefunden.</p>
            ) : (
              !isClosed && (
                <div className="cs-notice">
                  <Check className="cs-icon" aria-hidden />
                  <p className="cs-notice__text">Gerade ist nichts in der Werkstatt.</p>
                </div>
              )
            )}
            {hasMore && (
              <Link
                className="cs-button cs-button--secondary"
                scroll={false}
                href={{ query: { ...query, anzahl: limit + repairPageSize } }}
              >
                Weitere anzeigen
              </Link>
            )}
          </section>
          <p className="app-more-views cs-small">
            {isClosed ? (
              <Link href="/werkstatt">Offene Werkstattaufträge</Link>
            ) : (
              counts.closed > 0 && (
                <Link href="/werkstatt?zeigen=abgeschlossen">Abgeschlossene Werkstattaufträge</Link>
              )
            )}
          </p>
        </div>
        {due.length > 0 && (
          <div className="app-split__column">
            <DueWork
              groups={due}
              today={day}
              canManage={canManage && can(user.roles, 'deadlines:manage')}
            />
          </div>
        )}
      </div>
    </>
  );
}

const dueLimit = 20;

/** Prüfungen und Wartungen kommen von selbst hierher, sobald ihr Vorlauf beginnt. */
function DueWork({
  groups,
  today: day,
  canManage,
}: {
  groups: DueWorkGroup[];
  today: string;
  canManage: boolean;
}) {
  return (
    <section className="app-section">
      <h2 className="cs-title-2">Prüfungen und Wartungen</h2>
      <ul className="app-pack app-full">
        {groups.slice(0, dueLimit).map((group) => (
          <li className="cs-row" key={group.id}>
            <div className="cs-row__text app-changes">
              <div className="cs-strong">{group.label}</div>
              <div className="cs-small cs-muted">
                {[group.name, groupDetail(group)].filter(Boolean).join(', ')}
              </div>
              <DueDate deadline={group} today={day} />
            </div>
            {canManage && (
              <div className="app-row-actions">
                {group.items.length === 1 && (
                  <Link
                    className="cs-button cs-button--quiet"
                    href={reportHref({ type: group.type, id: group.targetId }, { frist: group.id })}
                    aria-label={`Werkstattauftrag anlegen: ${group.label}, ${group.name}`}
                  >
                    <Wrench className="cs-icon" aria-hidden />
                    Auftrag
                  </Link>
                )}
                <Link
                  className="cs-button cs-button--secondary"
                  href={checkHref(group)}
                  aria-label={`${group.label} erledigen: ${group.name}`}
                >
                  <Check className="cs-icon" aria-hidden />
                  Erledigen
                </Link>
              </div>
            )}
          </li>
        ))}
      </ul>
      {groups.length > dueLimit && (
        <Link className="cs-button cs-button--secondary" href="/fristen">
          Alle {groups.length} ansehen
        </Link>
      )}
    </section>
  );
}
