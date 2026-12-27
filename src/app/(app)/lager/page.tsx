import { Plus, ScanLine, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../../components/logo.tsx';
import { can } from '../../../server/permissions.ts';
import { articles, categories } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import { formatEuro } from '../../../server/stock/amounts.ts';
import { articlePageSize } from '../../../server/stock/articles.ts';
import { StockHeader } from './_teile/header.tsx';
import { StockFilter } from './filter.tsx';

export const metadata: Metadata = { title: 'Lager' };

const views = {
  knapp: { only: 'low', title: 'Unter Mindestbestand' },
  defekt: { only: 'defective', title: 'Mit defekten Geräten' },
  ausgelistet: { only: 'inactive', title: 'Ausgelistet' },
} as const;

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

  const [{ articles: rows, hasMore }, counts, categoryList] = await Promise.all([
    articles.list(user, { search, categoryId, only: view?.only, limit }),
    articles.counts(user),
    categories.list(user),
  ]);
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
        <>
          {counts.low > 0 && !view && (
            <div className="cs-notice cs-notice--warning">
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
                  <th scope="col" className="app-desktop">
                    Lagerort
                  </th>
                  <th scope="col" className="cs-num">
                    Bestand
                  </th>
                  {showPrices && (
                    <th scope="col" className="cs-num app-desktop">
                      Miete pro Tag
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
                          {row.description || row.category}
                          {row.location && <span className="app-phone">, {row.location}</span>}
                        </span>
                        {row.defective > 0 && (
                          <span className="cs-small app-warning">{row.defective} defekt</span>
                        )}
                        {row.isLow && (
                          <span className="cs-small app-warning">
                            Unter Mindestbestand ({row.minStock})
                          </span>
                        )}
                      </Link>
                    </th>
                    <td className="cs-small cs-muted app-desktop">{row.location ?? '–'}</td>
                    <td className="cs-num cs-strong">{row.stock.toLocaleString('de-DE')}</td>
                    {showPrices && (
                      <td className="cs-num app-desktop">
                        {row.dailyPriceCents === null ? '–' : formatEuro(row.dailyPriceCents)}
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
        </>
      )}
    </>
  );
}
