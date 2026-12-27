import { Check, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../../components/logo.tsx';
import { UrlFilter } from '../../../components/url-filter.tsx';
import { can } from '../../../server/permissions.ts';
import { deadlines } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import { today } from '../../../server/today.ts';
import { DeadlineTable } from './_teile/deadline-table.tsx';

export const metadata: Metadata = { title: 'Fristen' };

const only = { fahrzeuge: 'vehicle', material: 'stock', personal: 'person' } as const;
const isArea = (value: unknown): value is keyof typeof only =>
  typeof value === 'string' && Object.hasOwn(only, value);
const pageSize = 100;

type Search = Partial<Record<'suche' | 'bereich' | 'anzahl', string | string[]>>;

export default async function DeadlinesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission('deadlines:read');
  const query = await searchParams;
  const search = typeof query.suche === 'string' ? query.suche : '';
  const area = isArea(query.bereich) ? query.bereich : null;
  const limit = Math.min(Math.max(Number(query.anzahl) || 0, pageSize), 5000);
  const list = await deadlines.list(user, { search, only: area ? only[area] : undefined });
  const canManage = can(user.roles, 'deadlines:manage');
  const isFiltered = Boolean(search || area);
  const later = list.filter((one) => one.state === 'ok');
  const now = list.filter((one) => one.state !== 'ok');
  const add = canManage && (
    <Link className="cs-button cs-button--primary" href="/fristen/neu">
      <Plus className="cs-icon" aria-hidden />
      Frist anlegen
    </Link>
  );
  if (list.length === 0 && !isFiltered) {
    return (
      <>
        <h1 className="cs-title-1">Fristen</h1>
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Noch keine Fristen</h2>
          <p className="cs-muted">
            Hauptuntersuchung, UVV, elektrische Prüfung oder Leasingende: Trag ein, wann es fällig
            ist, und CrewStage erinnert dich rechtzeitig auf „Heute“.
          </p>
          {add}
        </div>
      </>
    );
  }
  const day = today();
  return (
    <>
      <div className="cs-bar">
        <h1 className="cs-title-1">Fristen</h1>
        {add}
      </div>
      <UrlFilter
        search={{
          label: 'Fristen suchen',
          placeholder: 'Fahrzeug, Material, Geräte-ID, Art der Frist',
        }}
        choice={{
          param: 'bereich',
          label: 'Nach Bereich filtern',
          options: [
            { value: '', label: 'Alles' },
            { value: 'fahrzeuge', label: 'Fahrzeuge' },
            { value: 'material', label: 'Material' },
            ...(can(user.roles, 'staff:read') ? [{ value: 'personal', label: 'Personal' }] : []),
          ],
        }}
      />
      {list.length === 0 && (
        <div className="cs-empty">
          <h2 className="cs-title-2">
            {search ? `Keine Frist zu „${search}“ gefunden` : 'Hier gibt es keine Fristen'}
          </h2>
        </div>
      )}
      {now.length > 0 ? (
        <section className="app-section">
          <h2 className="cs-title-2">Fällig</h2>
          <DeadlineTable groups={now} today={day} user={user} />
        </section>
      ) : (
        list.length > 0 &&
        !isFiltered && (
          <div className="cs-notice">
            <Check className="cs-icon" aria-hidden />
            <p className="cs-notice__text">Gerade ist nichts fällig.</p>
          </div>
        )
      )}
      {later.length > 0 && (
        <section className="app-section">
          <h2 className="cs-title-2">Später</h2>
          <DeadlineTable groups={later.slice(0, limit)} today={day} user={user} />
          {later.length > limit && (
            <Link
              className="cs-button cs-button--secondary"
              scroll={false}
              href={{ query: { ...query, anzahl: limit + pageSize } }}
            >
              Weitere anzeigen
            </Link>
          )}
        </section>
      )}
    </>
  );
}
