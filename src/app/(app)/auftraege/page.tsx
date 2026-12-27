import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../../components/logo.tsx';
import { UrlFilter } from '../../../components/url-filter.tsx';
import { orderPageSize, type OrderView } from '../../../server/orders/orders.ts';
import { can } from '../../../server/permissions.ts';
import { bookings, orders } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import { today } from '../../../server/today.ts';
import { OrdersHeader } from './_teile/header.tsx';
import { OrderTable } from './_teile/order-table.tsx';

export const metadata: Metadata = { title: 'Aufträge' };

const views: Record<string, OrderView> = { vergangen: 'past', abgesagt: 'cancelled' };

type Search = Partial<Record<'suche' | 'zeigen' | 'anzahl', string | string[]>>;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission('orders:read');
  const params = await searchParams;
  const search = typeof params.suche === 'string' ? params.suche : '';
  const view = views[String(params.zeigen)] ?? 'current';
  const limit = Math.min(Math.max(Number(params.anzahl) || 0, orderPageSize), 2000);
  const seesAll = can(user.roles, 'orders:read-all');

  const [{ orders: rows, hasMore }, hasAny, short] = await Promise.all([
    orders.list(user, { search, view, limit }),
    orders.hasAny(user),
    seesAll && view === 'current' ? bookings.allShortages(user) : [],
  ]);
  const add = can(user.roles, 'orders:manage') && (
    <Link className="cs-button cs-button--primary" href="/auftraege/neu">
      <Plus className="cs-icon" aria-hidden />
      Auftrag anlegen
    </Link>
  );
  return (
    <>
      <OrdersHeader user={user}>{hasAny && add}</OrdersHeader>
      {!hasAny ? (
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Noch keine Aufträge</h2>
          <p className="cs-muted">
            {add
              ? 'Ein Auftrag ist eine Veranstaltung oder ein Verleih. Daran hängen Zeitraum, Kunde und das Material.'
              : 'Sobald dich das Büro für einen fest gebuchten Auftrag einplant, findest du ihn hier.'}
          </p>
          {add}
        </div>
      ) : (
        <>
          <UrlFilter
            search={{ label: 'Aufträge suchen', placeholder: 'Name, Kunde, Ort oder Nummer' }}
            choice={{
              param: 'zeigen',
              label: 'Welche Aufträge',
              options: [
                { value: '', label: 'Aktuell' },
                { value: 'vergangen', label: 'Vergangen' },
                ...(seesAll ? [{ value: 'abgesagt', label: 'Abgesagt' }] : []),
              ],
            }}
          />
          {rows.length === 0 ? (
            <div className="cs-empty">
              <h2 className="cs-title-2">
                {search ? `Kein Auftrag mit „${search}“ gefunden` : 'Hier ist nichts'}
              </h2>
            </div>
          ) : (
            <OrderTable
              orders={rows}
              today={today()}
              overbooked={new Set(short.flatMap((one) => one.orders.map((o) => o.orderId)))}
            />
          )}
          {hasMore && (
            <Link
              className="cs-button cs-button--secondary"
              scroll={false}
              href={{ query: { ...params, anzahl: limit + orderPageSize } }}
            >
              Weitere anzeigen
            </Link>
          )}
        </>
      )}
    </>
  );
}
