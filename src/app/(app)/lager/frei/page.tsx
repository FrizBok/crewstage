import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { UrlFilter } from '../../../../components/url-filter.tsx';
import { addDays, calendarDay, formatPeriod, laterDay } from '../../../../server/dates.ts';
import { InputError } from '../../../../server/input.ts';
import { articles, bookings, categories } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { articlePageSize } from '../../../../server/stock/articles.ts';
import { today } from '../../../../server/today.ts';
import { DayHead, dayCount, daysFrom, Free } from '../_teile/free.tsx';
import { StockHeader } from '../_teile/header.tsx';
import { DayPicker } from './day-picker.tsx';

export const metadata: Metadata = { title: 'Frei pro Tag' };

type Search = Partial<Record<'suche' | 'gewerk' | 'anzahl' | 'ab', string | string[]>>;

export default async function FreePage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission('stock:read');
  const params = await searchParams;
  const search = typeof params.suche === 'string' ? params.suche : '';
  const categoryId = typeof params.gewerk === 'string' ? params.gewerk : '';
  const limit = Math.min(Math.max(Number(params.anzahl) || 0, articlePageSize), 5000);
  const now = today();
  // Was vorbei ist, wird nicht mehr gerechnet.
  const from = laterDay(dayFrom(params.ab) ?? now, now);

  const [{ articles: rows, hasMore }, categoryList] = await Promise.all([
    articles.list(user, { search, categoryId, limit }),
    categories.list(user),
  ]);
  const free = await bookings.perDay(
    user,
    rows.map((row) => row.id),
    from,
    dayCount,
  );
  const shift = (count: number) => ({
    query: { ...params, ab: laterDay(addDays(from, count), now) },
  });
  return (
    <>
      <StockHeader roles={user.roles} />
      <UrlFilter
        search={{ label: 'Material suchen', placeholder: 'Bezeichnung, Lagerort' }}
        choice={{
          param: 'gewerk',
          label: 'Nach Gewerk filtern',
          options: [
            { value: '', label: 'Alles' },
            ...categoryList.map((one) => ({ value: one.id, label: one.name })),
          ],
        }}
      />
      <div className="cs-bar">
        <h2 className="cs-title-2">
          Frei pro Tag, {formatPeriod(from, addDays(from, dayCount - 1), now)}
        </h2>
        <div className="cs-bar__group">
          {from > now && (
            <Link
              className="cs-button cs-button--secondary"
              href={shift(-7)}
              aria-label="Eine Woche zurück"
            >
              <ChevronLeft className="cs-icon" aria-hidden />
            </Link>
          )}
          <DayPicker key={from} day={from} min={now} />
          <Link
            className="cs-button cs-button--secondary"
            href={shift(7)}
            aria-label="Eine Woche weiter"
          >
            <ChevronRight className="cs-icon" aria-hidden />
          </Link>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="cs-empty">
          <h2 className="cs-title-2">
            {search ? `Kein Material mit „${search}“ gefunden` : 'Hier ist noch kein Material'}
          </h2>
        </div>
      ) : (
        <div className="cs-scroll">
          <table className="cs-table app-free">
            <thead>
              <tr>
                <th scope="col">Material</th>
                {daysFrom(from).map((day) => (
                  <DayHead key={day} day={day} />
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const { capacity, free: counts } = free.get(row.id)!;
                return (
                  <tr key={row.id}>
                    <th scope="row">
                      <Link className="app-cell-link" href={`/lager/material/${row.id}`}>
                        <span className="cs-strong">{row.name}</span>
                        <span className="cs-small cs-muted">
                          {capacity.toLocaleString('de-DE')} einsatzbereit
                        </span>
                      </Link>
                    </th>
                    {counts.map((count, index) => (
                      <td className="cs-day" key={index}>
                        <Free count={count} capacity={capacity} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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
    </>
  );
}

/** Der Tag steht in der Adresse, dort kann alles Mögliche stehen. */
function dayFrom(value: unknown): string | null {
  try {
    return calendarDay('ab', value);
  } catch (error) {
    if (error instanceof InputError) return null;
    throw error;
  }
}
