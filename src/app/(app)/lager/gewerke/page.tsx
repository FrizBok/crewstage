import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { categories } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { StockHeader } from '../_teile/header.tsx';
import { createCategory } from '../actions.ts';
import { CategoryForm } from './form.tsx';

export const metadata: Metadata = { title: 'Gewerke' };

export default async function CategoriesPage() {
  const user = await requirePermission('stock:manage');
  return (
    <>
      <StockHeader roles={user.roles} />
      <div className="app-split app-split--lead">
        <section className="app-section">
          <h2 className="cs-title-2">Gewerk anlegen</h2>
          <CategoryForm action={createCategory} submit="Gewerk anlegen" />
        </section>
        <section className="app-section">
          <h2 className="cs-title-2">Gewerke</h2>
          <ul className="app-full app-row-grid">
            {(await categories.list(user)).map(({ id, name, shortCode, articles }) => (
              <li key={id}>
                <Link className="cs-row app-row-link" href={`/lager/gewerke/${id}`}>
                  <span className="cs-row__text">
                    <span className="cs-strong">{name}</span>
                    {shortCode && <span className="cs-muted"> {shortCode}</span>}
                  </span>
                  <span className="cs-small cs-muted">{articles} Artikel</span>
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
