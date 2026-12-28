import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../../../components/logo.tsx';
import { units } from '../../../../server/documents/model.ts';
import { company, services } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import { DocumentsHeader } from '../_teile/header.tsx';

export const metadata: Metadata = { title: 'Preisliste' };

export default async function ServicesPage() {
  const user = await requirePermission('prices:manage');
  const [list, { taxation }] = await Promise.all([
    services.list(user),
    company.get(tenantOf(user)),
  ]);
  const add = (
    <Link className="cs-button cs-button--primary" href="/angebote/preisliste/neu">
      <Plus className="cs-icon" aria-hidden />
      Leistung anlegen
    </Link>
  );
  return (
    <>
      <DocumentsHeader user={user}>{list.length > 0 && add}</DocumentsHeader>
      {list.length === 0 ? (
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Noch keine Leistungen</h2>
          <p className="cs-muted">
            Hier steht alles, was kein Material ist: Technikerstunden, Transport, Auf- und Abbau. Im
            Angebot wählst du es dann aus der Liste.
          </p>
          {add}
        </div>
      ) : (
        <>
          <table className="cs-table app-stock">
            <thead>
              <tr>
                <th scope="col">Leistung</th>
                <th scope="col" className="app-desktop">
                  Beschreibung
                </th>
                <th scope="col" className="cs-num">
                  Preis{taxation === 'standard' && ', netto'}
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map(({ id, name, description, unit, priceCents }) => (
                <tr key={id}>
                  <th scope="row">
                    <Link className="app-cell-link" href={`/angebote/preisliste/${id}`}>
                      <span className="cs-strong">{name}</span>
                    </Link>
                  </th>
                  <td className="cs-small cs-muted app-desktop">{description || '–'}</td>
                  <td className="cs-num">
                    {formatEuro(priceCents)}
                    <div className="cs-small cs-muted">
                      {unit === 'flat' ? 'pauschal' : `je ${units[unit].choice}`}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="cs-small cs-muted app-text">
            Mietpreise für Material stehen im Lager beim Material selbst. Ändert sich hier ein
            Preis, bleiben vorhandene Belege, wie sie sind.
          </p>
        </>
      )}
    </>
  );
}
