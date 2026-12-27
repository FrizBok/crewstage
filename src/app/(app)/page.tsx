import { Check, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../components/logo.tsx';
import type { CurrentUser } from '../../server/auth.ts';
import { can } from '../../server/permissions.ts';
import { company, mail, team } from '../../server/runtime.ts';
import { requireUser, tenantOf } from '../../server/session.ts';

export const metadata: Metadata = { title: 'Heute' };

export default async function TodayPage() {
  const user = await requireUser();
  const steps = can(user.role, 'users:manage') ? await firstSteps(user) : [];
  const isOpen = steps.some((step) => !step.done);
  return (
    <>
      <h1 className="cs-title-1">Heute</h1>
      {isOpen ? (
        <section>
          <h2 className="cs-title-2">Erste Schritte</h2>
          <ul>
            {steps.map((step) => (
              <li key={step.href}>
                <Link
                  className={`cs-row app-row-link ${step.done ? 'cs-row--done' : ''}`}
                  href={step.href}
                >
                  <div className="cs-row__text">
                    <div className="cs-strong">{step.title}</div>
                    <div className="cs-small cs-muted">{step.text}</div>
                  </div>
                  {step.done ? (
                    <span className="cs-row__value">
                      <Check className="cs-icon" aria-hidden />
                      Erledigt
                    </span>
                  ) : (
                    <ChevronRight className="cs-icon" aria-hidden />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Heute steht nichts an</h2>
          <p className="cs-muted">
            Sobald Lager und Aufträge dazukommen, siehst du hier, was rausgeht, was zurückkommt und
            was fällig ist.
          </p>
        </div>
      )}
    </>
  );
}

async function firstSteps(user: CurrentUser) {
  const [own, members, mailSettings] = await Promise.all([
    company.get(tenantOf(user)),
    team.list(user),
    user.isOperator ? mail.system.settings() : null,
  ]);
  return [
    {
      href: '/einstellungen/firma',
      title: 'Firmendaten und Logo eintragen',
      text: 'Stehen später auf Angeboten und Lieferscheinen.',
      done: Boolean(own.street && own.city && own.logoFileId),
    },
    ...(user.isOperator
      ? [
          {
            href: '/einstellungen/crewstage',
            title: 'E-Mail-Versand von CrewStage einrichten',
            text: 'Damit Einladungen von selbst ankommen. Ohne ihn gibst du Links weiter.',
            done: mailSettings !== null,
          },
        ]
      : []),
    {
      href: '/einstellungen/nutzer',
      title: 'Team einladen',
      text: 'Jede Person bekommt ihren eigenen Zugang mit einer Rolle.',
      done: members.length > 1,
    },
  ];
}
