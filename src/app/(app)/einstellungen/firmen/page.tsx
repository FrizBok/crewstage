import { ChevronRight, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { statusLabels } from '../../../../components/roles.ts';
import { companies } from '../../../../server/runtime.ts';
import { requireOperator } from '../../../../server/session.ts';

export const metadata: Metadata = { title: 'Alle Firmen' };

export default async function CompaniesPage() {
  const operator = await requireOperator();
  return (
    <section>
      <div className="cs-bar">
        <h2 className="cs-title-2">Alle Firmen</h2>
        <Link className="cs-button cs-button--primary" href="/einstellungen/firmen/neu">
          <Plus className="cs-icon" aria-hidden />
          Firma anlegen
        </Link>
      </div>
      <p className="app-text cs-muted">
        Nur du als Betreiber von CrewStage siehst diese Seite. Die Daten der Firmen bleiben auch für
        dich getrennt.
      </p>
      <ul>
        {(await companies.list(operator)).map((company) => (
          <li key={company.id}>
            <Link className="cs-row app-row-link" href={`/einstellungen/firmen/${company.id}`}>
              <div className="cs-row__text">
                <div className="cs-strong">{company.name}</div>
                <div className="cs-small cs-muted app-changes">{company.chef.name}</div>
              </div>
              <div className="app-row__meta">
                <span className="cs-small cs-muted">
                  {statusLabels[company.isActive ? 'active' : 'invited']}
                </span>
              </div>
              <ChevronRight className="cs-icon" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
