import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { UrlFilter } from '../../../../../components/url-filter.tsx';
import { formatPeriod } from '../../../../../server/dates.ts';
import { itemKey } from '../../../../../server/orders/availability.ts';
import { articles, bookings, cases, categories, orders } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { articlePageSize } from '../../../../../server/stock/articles.ts';
import { today } from '../../../../../server/today.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { ShortageNotice } from '../../_teile/shortage-notice.tsx';
import { BookForm } from './book-form.tsx';

export const metadata: Metadata = { title: 'Material buchen' };

const onlyCases = 'cases';

type Search = Partial<Record<'suche' | 'gewerk' | 'anzahl', string | string[]>>;

export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const user = await requirePermission('orders:manage');
  const { id } = await params;
  const query = await searchParams;
  const search = typeof query.suche === 'string' ? query.suche : '';
  const category = typeof query.gewerk === 'string' ? query.gewerk : '';
  const limit = Math.min(Math.max(Number(query.anzahl) || 0, articlePageSize), 5000);

  const [order, choices, found, caseList, categoryList] = await Promise.all([
    orders.get(user, id),
    bookings.choices(user, id),
    category === onlyCases
      ? { articles: [], hasMore: false }
      : articles.list(user, { search, categoryId: category, limit }),
    cases.list(user),
    categories.list(user),
  ]);
  if (!order || !choices) notFound();
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const foundCases =
    category && category !== onlyCases
      ? []
      : caseList.filter((one) =>
          words.every((word) => `${one.name} ${one.location ?? ''}`.toLowerCase().includes(word)),
        );
  const booked = order.lines.filter((line) => line.booked > 0);
  const day = today();
  const amountOf = (key: string) => choices.booked.get(key) ?? 0;
  const freeOf = (key: string) => choices.free.get(key) ?? 0;
  const isCancelled = order.status === 'cancelled';
  return (
    <>
      <div className="app-head">
        <BackLink href={`/auftraege/${id}`}>{order.name}</BackLink>
        <div className="cs-bar">
          <h1 className="cs-title-1">Material buchen</h1>
          <Link className="cs-button cs-button--primary" href={`/auftraege/${id}`}>
            Fertig
          </Link>
        </div>
        <p className="cs-muted">
          Frei ist, was {order.startsOn === order.endsOn ? 'am' : 'vom'}{' '}
          {formatPeriod(order.startsOn, order.endsOn, day)} durchgehend verfügbar ist.
        </p>
      </div>
      {isCancelled && (
        <div className="cs-notice">
          <p className="cs-notice__text">
            Der Auftrag ist abgesagt. Nimm ihn wieder auf, bevor du etwas buchst.
          </p>
        </div>
      )}
      <ShortageNotice shortages={order.shortages} today={day} />
      <div className="app-split">
        <div className="app-split__column">
          <UrlFilter
            search={{ label: 'Material suchen', placeholder: 'Bezeichnung, Lagerort' }}
            choice={{
              param: 'gewerk',
              label: 'Nach Gewerk filtern',
              options: [
                { value: '', label: 'Alles' },
                ...categoryList.map((one) => ({ value: one.id, label: one.name })),
                ...(caseList.length ? [{ value: onlyCases, label: 'Cases' }] : []),
              ],
            }}
          />
          {foundCases.length + found.articles.length === 0 && (
            <div className="cs-empty">
              <h2 className="cs-title-2">
                {search ? `Kein Material mit „${search}“ gefunden` : 'Hier ist nichts'}
              </h2>
            </div>
          )}
          <ul className="app-book">
            {foundCases.map((one) => {
              const key = itemKey('case', one.id);
              return (
                <li className="cs-row" key={key}>
                  <div className="cs-row__text app-changes">
                    <div className="cs-strong">{one.name}</div>
                    <div className="cs-small cs-muted">
                      {['Case', one.location].filter(Boolean).join(', ')}
                    </div>
                  </div>
                  <BookForm
                    orderId={id}
                    type="case"
                    id={one.id}
                    name={one.name}
                    booked={amountOf(key)}
                    free={freeOf(key)}
                    today={day}
                  />
                </li>
              );
            })}
            {found.articles.map((one) => {
              const key = itemKey('article', one.id);
              return (
                <li className="cs-row" key={key}>
                  <div className="cs-row__text app-changes">
                    <div className="cs-strong">{one.name}</div>
                    <div className="cs-small cs-muted">
                      {[one.description || one.category, one.location].filter(Boolean).join(', ')}
                    </div>
                  </div>
                  <BookForm
                    orderId={id}
                    type="article"
                    id={one.id}
                    name={one.name}
                    booked={amountOf(key)}
                    free={freeOf(key)}
                    capacity={one.stock - one.defective}
                    today={day}
                  />
                </li>
              );
            })}
          </ul>
          {found.hasMore && (
            <Link
              className="cs-button cs-button--secondary"
              scroll={false}
              href={{ query: { ...query, anzahl: limit + articlePageSize } }}
            >
              Weitere anzeigen
            </Link>
          )}
        </div>
        <aside className="app-split__column app-wide" aria-label="Schon gebucht">
          <section className="app-section">
            <h2 className="cs-title-2">Schon gebucht</h2>
            {booked.length === 0 && <p className="cs-muted">Noch nichts.</p>}
            <ul className="app-full">
              {booked.map((line) => (
                <li className="cs-row" key={itemKey(line.type, line.id)}>
                  <span className="cs-row__text cs-strong app-changes">{line.name}</span>
                  <span className="cs-row__value">{line.booked}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
