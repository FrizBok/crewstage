import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { locations } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { locationOptions } from '../_teile/details.tsx';
import { StockHeader } from '../_teile/header.tsx';
import { createLocation } from '../actions.ts';
import { LocationForm } from './form.tsx';

export const metadata: Metadata = { title: 'Lagerorte' };

export default async function LocationsPage() {
  const user = await requirePermission('stock:manage');
  const list = await locations.list(user);
  return (
    <>
      <StockHeader roles={user.roles} />
      <div className="app-split app-split--lead">
        <section className="app-section">
          <h2 className="cs-title-2">Lagerort anlegen</h2>
          <LocationForm
            action={createLocation}
            submit="Lagerort anlegen"
            parents={locationOptions(list)}
          />
        </section>
        <section className="app-section">
          <h2 className="cs-title-2">Lagerorte</h2>
          {list.length === 0 && (
            <p className="cs-muted">
              Noch keine. Fang mit der Halle an, dann kommen die Regale darin.
            </p>
          )}
          <ul className="app-full app-row-grid">
            {list.map(({ id, name, path }) => (
              <li key={id}>
                <Link className="cs-row app-row-link" href={`/lager/orte/${id}`}>
                  <div className="cs-row__text">
                    <div className="cs-strong">{name}</div>
                    {path !== name && <div className="cs-small cs-muted">{path}</div>}
                  </div>
                  <ChevronRight className="cs-icon" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
