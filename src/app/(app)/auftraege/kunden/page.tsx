import { ChevronRight, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../../../components/logo.tsx';
import { UrlFilter } from '../../../../components/url-filter.tsx';
import { customers } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { OrdersHeader } from '../_teile/header.tsx';

export const metadata: Metadata = { title: 'Kunden' };

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ suche?: string | string[] }>;
}) {
  const user = await requirePermission('customers:manage');
  const { suche } = await searchParams;
  const search = typeof suche === 'string' ? suche : '';
  const list = await customers.list(user, search);
  const isEmpty = list.length === 0 && !search;
  const add = (
    <Link className="cs-button cs-button--primary" href="/auftraege/kunden/neu">
      <Plus className="cs-icon" aria-hidden />
      Kunde anlegen
    </Link>
  );
  return (
    <>
      <OrdersHeader user={user}>{!isEmpty && add}</OrdersHeader>
      {isEmpty ? (
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Noch keine Kunden</h2>
          <p className="cs-muted">
            Neue Kunden entstehen auch direkt beim Anlegen eines Auftrags. Hier trägst du
            Ansprechpartner und Adresse nach.
          </p>
          {add}
        </div>
      ) : (
        <>
          <UrlFilter
            search={{ label: 'Kunden suchen', placeholder: 'Name, Ansprechpartner, Ort' }}
          />
          {list.length === 0 && (
            <div className="cs-empty">
              <h2 className="cs-title-2">Kein Kunde mit „{search}“ gefunden</h2>
            </div>
          )}
          <ul>
            {list.map((one) => (
              <li key={one.id}>
                <Link className="cs-row app-row-link" href={`/auftraege/kunden/${one.id}`}>
                  <div className="cs-row__text">
                    <div className="cs-strong">{one.name}</div>
                    <div className="cs-small cs-muted">
                      {[one.contact, one.city].filter(Boolean).join(', ') || 'Noch keine Angaben'}
                    </div>
                  </div>
                  <ChevronRight className="cs-icon" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
