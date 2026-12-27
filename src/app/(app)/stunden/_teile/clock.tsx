'use client';

import { ChevronDown, Coffee, Pencil, Play, Square, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useActionState, useEffect, useState } from 'react';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import type { FormState } from '../../../../server/form.ts';
import type { HoursEntry } from '../../../../server/staff/hours.ts';
import { formatMinutes } from '../../werkstatt/_teile/amounts.ts';
import { pauseClock, resumeClock, startClock, stopClock } from '../actions.ts';
import type { PurposeOption } from './purposes.ts';

type Running = Pick<
  HoursEntry,
  'id' | 'day' | 'start' | 'minutes' | 'pausedSince' | 'isForgotten' | 'purpose'
>;

/** Die eigene Uhr: Beginnen, Pause, Weiter, Feierabend. */
export function Clock({
  running,
  since,
  purposes,
  showsLink,
}: {
  running: Running | null;
  /** Wann sie losging, in Worten. */
  since: string;
  purposes: PurposeOption[];
  /** Außerhalb der Seite „Stunden“ führt ein Link dorthin. */
  showsLink: boolean;
}) {
  if (!running) return <StartForm purposes={purposes} showsLink={showsLink} />;
  const editHref = `/stunden/eintrag/${running.id}`;
  if (running.isForgotten) {
    return (
      <section className="cs-notice cs-notice--warning" aria-label="Meine Uhr">
        <TriangleAlert className="cs-icon" aria-hidden />
        <p className="cs-notice__text">Deine Uhr läuft seit {since}. Wann war Feierabend?</p>
        <Link className="cs-button cs-button--secondary" href={editHref}>
          Ende eintragen
        </Link>
      </section>
    );
  }
  const { pausedSince, purpose } = running;
  return (
    <section className="app-clock" aria-label="Meine Uhr">
      <div className="app-clock__text">
        <div className="cs-figure">
          <Elapsed key={`${running.minutes}${pausedSince}`} running={running} />
        </div>
        <div className="cs-small cs-muted app-changes">
          {pausedSince ? `Pause seit ${pausedSince} Uhr` : `Seit ${since}`}
          {purpose && `, ${purpose.name}`}
        </div>
      </div>
      <div className="app-clock__actions">
        <Link className="cs-button cs-button--quiet" href={editHref}>
          <Pencil className="cs-icon" aria-hidden />
          Ändern
        </Link>
        {pausedSince ? (
          <ClockButton key="resume" action={resumeClock} variant="primary">
            <Play className="cs-icon" aria-hidden />
            Weiter
          </ClockButton>
        ) : (
          <ClockButton key="pause" action={pauseClock}>
            <Coffee className="cs-icon" aria-hidden />
            Pause
          </ClockButton>
        )}
        <ClockButton key="stop" action={stopClock} variant={pausedSince ? 'secondary' : 'primary'}>
          <Square className="cs-icon" aria-hidden />
          Feierabend
        </ClockButton>
      </div>
    </section>
  );
}

function StartForm({ purposes, showsLink }: { purposes: PurposeOption[]; showsLink: boolean }) {
  const [state, action] = useActionState(startClock, {});
  return (
    <section className="app-clock" aria-label="Meine Uhr">
      <form className="app-clock__start" action={action}>
        {purposes.length > 1 && (
          <span className="cs-select">
            <select
              className="cs-input"
              name="purpose"
              aria-label="Wofür arbeitest du?"
              defaultValue={state.values?.purpose ?? ''}
            >
              {purposes.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronDown className="cs-icon" aria-hidden />
          </span>
        )}
        <SubmitButton>
          <Play className="cs-icon" aria-hidden />
          Arbeit beginnen
        </SubmitButton>
      </form>
      {showsLink && (
        <Link className="cs-button cs-button--quiet" href="/stunden">
          Meine Stunden
        </Link>
      )}
      <FormError state={state} />
    </section>
  );
}

function ClockButton({
  action: run,
  variant = 'secondary',
  children,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  variant?: 'primary' | 'secondary';
  children: ReactNode;
}) {
  const [state, action] = useActionState(run, {});
  return (
    <form action={action}>
      <SubmitButton variant={variant}>{children}</SubmitButton>
      <FormError state={state} />
    </form>
  );
}

/** Zählt weiter, solange die Seite offen ist. Gerechnet und gespeichert wird auf dem Server. */
function Elapsed({ running }: { running: Running }) {
  const { minutes, pausedSince } = running;
  const [more, setMore] = useState(0);
  useEffect(() => {
    if (pausedSince) return;
    const openedAt = Date.now();
    const timer = setInterval(() => setMore(Math.floor((Date.now() - openedAt) / 60_000)), 5_000);
    return () => clearInterval(timer);
  }, [pausedSince]);
  return formatMinutes(minutes + more);
}
