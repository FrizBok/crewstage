import { Check, ChevronRight } from 'lucide-react';
import Link from 'next/link';

export interface Step {
  href: string;
  title: string;
  text: string;
  done: boolean;
}

/** Was beim Einrichten noch fehlt. Verschwindet, sobald alles erledigt ist. */
export function FirstSteps({ steps }: { steps: Step[] }) {
  if (steps.every((step) => step.done)) return null;
  return (
    <section>
      <h2 className="cs-title-2">Erste Schritte</h2>
      <ul className="app-steps">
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
  );
}
