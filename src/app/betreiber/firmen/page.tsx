import { ChevronRight, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { statusLabels } from '../../../components/roles.ts';
import { FirstSteps } from '../../../components/steps.tsx';
import type { CompanyOverview } from '../../../server/companies.ts';
import { companies, mail } from '../../../server/runtime.ts';
import { requireOperator } from '../../../server/session.ts';

export const metadata: Metadata = { title: 'Firmen' };

export default async function CompaniesPage() {
  const operator = await requireOperator();
  const [all, mailSettings] = await Promise.all([companies.list(operator), mail.system.settings()]);
  return (
    <>
      <div className="cs-bar">
        <h1 className="cs-title-1">Firmen</h1>
        <Link className="cs-button cs-button--primary" href="/betreiber/firmen/neu">
          <Plus className="cs-icon" aria-hidden />
          Firma anlegen
        </Link>
      </div>
      <FirstSteps
        steps={[
          {
            href: '/betreiber/firmen/eigene',
            title: 'Eigene Firma anlegen',
            text: 'Du bist dort Chef und nutzt denselben Login.',
            done: all.some((company) => company.isOwn),
          },
          {
            href: '/betreiber/versand',
            title: 'E-Mail-Versand einrichten',
            text: 'Damit Einladungen von selbst ankommen. Ohne ihn gibst du Links weiter.',
            done: mailSettings !== null,
          },
        ]}
      />
      {all.length > 0 && (
        <section>
          <h2 className="cs-title-2">Alle Firmen</h2>
          <ul>
            {all.map((company) => (
              <li key={company.id}>
                <Row company={company} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Row({ company }: { company: CompanyOverview }) {
  return (
    <Link className="cs-row app-row-link" href={`/betreiber/firmen/${company.id}`}>
      <div className="cs-row__text app-row__columns">
        <div className="cs-strong">{company.name}</div>
        <div className="cs-small cs-muted app-changes">{company.chef.name}</div>
      </div>
      <div className="app-row__meta">
        <span className="cs-small cs-muted">
          {company.isOwn ? 'Deine Firma' : statusLabels[company.isActive ? 'active' : 'invited']}
        </span>
      </div>
      <ChevronRight className="cs-icon" aria-hidden />
    </Link>
  );
}
