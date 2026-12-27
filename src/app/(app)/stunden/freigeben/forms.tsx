'use client';

import { Check } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useActionState, useRef, useState } from 'react';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { approveHours, decideAbsence } from '../actions.ts';

export interface PendingEntry {
  id: string;
  /** Kennung mit Stand, siehe HoursEntry.key */
  key: string;
  /** „Mo, 4. Januar, 8:00 bis 16:30“ */
  title: string;
  detail: string;
  minutes: string;
  hints: ReactNode;
}

/** Offene Einträge einer Person. Vorausgewählt ist alles. */
export function ApproveForm({ name, entries }: { name: string; entries: PendingEntry[] }) {
  const [state, action] = useActionState(approveHours, {});
  const [left, setLeft] = useState(() => new Set<string>());
  const chosen = entries.filter((one) => !left.has(one.key));
  return (
    <form
      className="app-full app-section"
      action={(data) => {
        for (const { key } of chosen) data.append('seen', key);
        action(data);
      }}
    >
      <ul className="app-pack app-full">
        {entries.map((one) => (
          <li className="cs-row" key={one.key}>
            <input
              className="app-tick"
              type="checkbox"
              aria-label={`${name}: ${one.title}`}
              checked={!left.has(one.key)}
              onChange={() => {
                const after = new Set(left);
                if (!after.delete(one.key)) after.add(one.key);
                setLeft(after);
              }}
            />
            <div className="cs-row__text app-changes">
              <Link className="app-plain-link" href={`/stunden/eintrag/${one.id}?von=freigeben`}>
                <span className="cs-strong">{one.title}</span>
              </Link>
              <div className="cs-small cs-muted">{one.detail}</div>
              {one.hints}
            </div>
            <span className="cs-row__value app-nowrap">{one.minutes}</span>
          </li>
        ))}
      </ul>
      <FormError state={state} />
      {chosen.length > 0 && (
        <SubmitButton>
          <Check className="cs-icon" aria-hidden />
          {chosen.length === 1 ? '1 Eintrag freigeben' : `${chosen.length} Einträge freigeben`}
        </SubmitButton>
      )}
    </form>
  );
}

/** Genehmigen geht sofort, beim Ablehnen lässt sich ein Grund dazuschreiben. */
export function DecideAbsence({ id, title }: { id: string; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [approved, approve] = useActionState(decideAbsence.bind(null, id, 'approved'), {});
  const [rejected, reject] = useActionState(decideAbsence.bind(null, id, 'rejected'), {});
  return (
    <>
      <FormError state={approved} />
      <div className="app-row-actions">
        <button
          type="button"
          className="cs-button cs-button--quiet"
          onClick={() => dialog.current?.showModal()}
        >
          Ablehnen
        </button>
        <form action={approve}>
          <SubmitButton variant="secondary">
            <Check className="cs-icon" aria-hidden />
            Genehmigen
          </SubmitButton>
        </form>
      </div>
      <dialog ref={dialog} className="cs-dialog" aria-label={`${title} ablehnen?`}>
        <form className="app-form" action={reject}>
          <h2 className="cs-title-2">{title} ablehnen?</h2>
          <FormError state={rejected} />
          <textarea
            className="cs-input app-textarea"
            name="answer"
            rows={3}
            aria-label="Grund (freiwillig)"
            placeholder="Grund (freiwillig)"
          />
          <div className="cs-dialog__actions">
            <button
              type="button"
              className="cs-button cs-button--secondary"
              onClick={() => dialog.current?.close()}
            >
              Abbrechen
            </button>
            <SubmitButton variant="danger">Ablehnen</SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
