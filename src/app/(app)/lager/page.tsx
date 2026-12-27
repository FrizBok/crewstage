import { Plus, ScanLine, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../../components/logo.tsx';
import { can } from '../../../server/permissions.ts';
import { articles, categories, company } from '../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../server/session.ts';
import { formatEuro } from '../../../server/stock/amounts.ts';
import { pricingLabels } from '../../../server/audit-texts.ts';
import { articlePageSize } from '../../../server/stock/articles.ts';
import { dailyRentLabel } from '../../../server/taxation.ts';
import { StockHeader } from './_teile/header.tsx';
import { StockFilter } from './filter.tsx';

export const metadata: Metadata = { title: 'Lager' };

const views = {
  knapp: { only: 'low', title: 'Unter Mindestbestand' },
  defekt: { only: 'defective', title: 'Mit defekten Geräten' },
  ausgelistet: { only: 'inactive', title: 'Ausgelistet' },
} as const;

/** So viel Material zeigt die Seitenspalte je Hinweis. */
const alertSize = 6;

type Search = Partial<Record<'suche' | 'gewerk' | 'nur' | 'anzahl', string | string[]>>;

export default async function StockPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission('stock:read');
  const params = await searchParams;
  const search = typeof params.suche === 'string' ? params.suche : '';
  const categoryId = typeof params.gewerk === 'string' ? params.gewerk : '';
  const nur = Object.keys(views).find((key) => key === params.nur) as
    keyof typeof views | undefined;
  const view = nur && views[nur];
  const limit = Math.min(Math.max(Number(params.anzahl) || 0, articlePageSize), 5000);

  const [{ articles: rows, hasMore }, counts, categoryList, low, defective, { taxation }] =
    await Promise.all([
      articles.list(user, { search, categoryId, only: view?.only, limit }),
      articles.counts(user),
      categories.list(user),
      articles.list(user, { only: 'low', limit: alertSize }),
      articles.list(user, { only: 'defective', limit: alertSize }),
      company.get(tenantOf(user)),
    ]);
  const hasAlerts = low.articles.length > 0 || defective.articles.length > 0;
  const canManage = can(user.roles, 'stock:manage');
  const showPrices = can(user.roles, 'prices:manage');
  const isFiltered = Boolean(search || categoryId || view);
  return (
    <>
      <StockHeader roles={user.roles}>
        <Link className="cs-button cs-button--secondary app-desktop" href="/scannen">
          <ScanLine className="cs-icon" aria-hidden />
          Scannen
        </Link>
        {canManage && counts.all > 0 && (
          <Link className="cs-button cs-button--primary" href="/lager/neu">
            <Plus className="cs-icon" aria-hidden />
            Material anlegen
          </Link>
        )}
      </StockHeader>
      {counts.all === 0 ? (
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Noch kein Material</h2>
          <p className="cs-muted">
            {canManage
              ? 'Leg an, was im Lager steht. Gleiche Geräte entstehen in einem Schritt, am Handy gleich mit Foto.'
              : 'Sobald jemand aus dem Lager Material anlegt, findest du es hier.'}
          </p>
          {canManage && (
            <Link className="cs-button cs-button--primary" href="/lager/neu">
              <Plus className="cs-icon" aria-hidden />
              Material anlegen
            </Link>
          )}
        </div>
      ) : (
        <div className={hasAlerts ? 'app-split' : 'app-split__column'}>
          <div className="app-split__column">
            {counts.low > 0 && !view && (
              <div className="cs-notice cs-notice--warning app-narrow">
                <TriangleAlert className="cs-icon" aria-hidden />
                <p className="cs-notice__text cs-strong">
                  {counts.low === 1
                    ? '1 Artikel ist unter dem Mindestbestand'
                    : `${counts.low} Artikel sind unter dem Mindestbestand`}
                </p>
                <Link className="cs-button cs-button--quiet" href="/lager?nur=knapp">
                  Ansehen
                </Link>
              </div>
            )}
            <StockFilter categories={categoryList} />
            {view && (
              <div className="cs-bar">
                <h2 className="cs-title-2">{view.title}</h2>
                <Link className="cs-button cs-button--quiet" href="/lager">
                  Alles zeigen
                </Link>
              </div>
            )}
            {rows.length === 0 ? (
              <div className="cs-empty">
                <h2 className="cs-title-2">
                  {search ? `Kein Material mit „${search}“ gefunden` : 'Hier ist nichts'}
                </h2>
                {isFiltered && (
                  // Neu laden leert auch das Suchfeld.
                  <a className="cs-button cs-button--secondary" href="/lager">
                    {search ? 'Suche leeren' : 'Alles zeigen'}
                  </a>
                )}
              </div>
            ) : (
              <table className="cs-table app-stock">
                <thead>
                  <tr>
                    <th scope="col">Material</th>
                    <th scope="col" className="app-roomy">
                      Gewerk
                    </th>
                    <th scope="col" className="app-desktop">
                      Lagerort
                    </th>
                    <th scope="col" className="app-roomy">
                      Hinweis
                    </th>
                    <th scope="col" className="cs-num">
                      Bestand
                    </th>
                    {showPrices && (
                      <th scope="col" className="cs-num app-desktop">
                        {dailyRentLabel(taxation)}
                      </th>
                    )}
                    {showPrices && (
                      <th scope="col" className="app-roomy">
                        Mehrere Tage
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">
                        <Link className="app-cell-link" href={`/lager/material/${row.id}`}>
                          <span className="cs-strong">{row.name}</span>
                          <span className="cs-small cs-muted">
                            {row.description || <span className="app-compact">{row.category}</span>}
                            {row.location && <span className="app-phone">, {row.location}</span>}
                          </span>
                          {warnings(row).map((warning) => (
                            <span className="cs-small app-warning app-compact" key={warning}>
                              {warning}
                            </span>
                          ))}
                        </Link>
                      </th>
                      <td className="cs-small cs-muted app-roomy">{row.category}</td>
                      <td className="cs-small cs-muted app-desktop">{row.location ?? '–'}</td>
                      <td className="cs-small app-warning app-roomy">{warnings(row).join(', ')}</td>
                      <td className="cs-num cs-strong">{row.stock.toLocaleString('de-DE')}</td>
                      {showPrices && (
                        <td className="cs-num app-desktop">
                          {row.dailyPriceCents === null ? '–' : formatEuro(row.dailyPriceCents)}
                        </td>
                      )}
                      {showPrices && (
                        <td className="cs-small cs-muted app-roomy">
                          {row.dailyPriceCents !== null && pricingLabels[row.pricing]}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {hasMore && (
              <Link
                className="cs-button cs-button--secondary"
                scroll={false}
                href={{ query: { ...params, anzahl: limit + articlePageSize } }}
              >
                Weitere anzeigen
              </Link>
            )}
            {!view && (
              <p className="app-more-views cs-small">
                <Link href="/lager?nur=defekt">Defekte Geräte</Link>
                <Link href="/lager?nur=ausgelistet">Ausgelistetes Material</Link>
              </p>
            )}
          </div>
          {hasAlerts && (
            <aside className="app-split__column app-wide" aria-label="Braucht Aufmerksamkeit">
              <Alerts title={views.knapp.title} href="/lager?nur=knapp" {...low}>
                {(row) => `${row.stock} von ${row.minStock}`}
              </Alerts>
              <Alerts title="Defekte Geräte" href="/lager?nur=defekt" {...defective}>
                {(row) => `${row.defective} defekt`}
              </Alerts>
            </aside>
          )}
        </div>
      )}
    </>
  );
}

const warnings = (row: Row) => [
  ...(row.defective > 0 ? [`${row.defective} defekt`] : []),
  ...(row.isLow ? [`Unter Mindestbestand (${row.minStock})`] : []),
];

type Row = Awaited<ReturnType<typeof articles.list>>['articles'][number];

/** Hinweise neben der Liste. Am kleineren Bildschirm stehen sie in der Liste selbst. */
function Alerts({
  title,
  href,
  articles: rows,
  hasMore,
  children,
}: {
  title: string;
  href: string;
  articles: Row[];
  hasMore: boolean;
  children: (row: Row) => string;
}) {
  if (rows.length === 0) return null;
  return (
    <section className="app-section">
      <h2 className="cs-title-2">{title}</h2>
      <ul className="app-full">
        {rows.map((row) => (
          <li key={row.id}>
            <Link className="cs-row app-row-link" href={`/lager/material/${row.id}`}>
              <div className="cs-row__text">
                <div className="cs-strong app-changes">{row.name}</div>
                {row.location && <div className="cs-small cs-muted">{row.location}</div>}
              </div>
              <span className="cs-row__value app-warning">{children(row)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {hasMore && (
        <Link className="cs-button cs-button--quiet" href={href}>
          Alle ansehen
        </Link>
      )}
    </section>
  );
}
