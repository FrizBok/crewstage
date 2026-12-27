import { ChevronRight, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../../../components/logo.tsx';
import { can } from '../../../../server/permissions.ts';
import { cases } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { StockHeader } from '../_teile/header.tsx';

export const metadata: Metadata = { title: 'Cases' };

export default async function CasesPage() {
  const user = await requirePermission('stock:read');
  const list = await cases.list(user);
  const add = can(user.roles, 'stock:manage') && (
    <Link className="cs-button cs-button--primary" href="/lager/cases/neu">
      <Plus className="cs-icon" aria-hidden />
      Case anlegen
    </Link>
  );
  return (
    <>
      <StockHeader roles={user.roles}>{list.length > 0 && add}</StockHeader>
      {list.length === 0 ? (
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Noch keine Cases</h2>
          <p className="cs-muted">
            Ein Case hält fest, was zusammengehört: ein Funkcase mit Empfängern und Handsendern,
            eine Kabelkiste oder ein Pult mit Netzteil.
          </p>
          {add}
        </div>
      ) : (
        <ul className="app-row-grid">
          {list.map((one) => (
            <li key={one.id}>
              <Link className="cs-row app-row-link" href={`/lager/cases/${one.id}`}>
                <div className="cs-row__text">
                  <div className="cs-strong">{one.name}</div>
                  <div className="cs-small cs-muted">{one.location ?? 'Noch kein Lagerort'}</div>
                  {one.defective > 0 && (
                    <div className="cs-small app-warning">{one.defective} defekt</div>
                  )}
                </div>
                <span className="cs-row__value">
                  {one.pieces === 0 ? 'Leer' : one.pieces === 1 ? '1 Teil' : `${one.pieces} Teile`}
                </span>
                <ChevronRight className="cs-icon" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
