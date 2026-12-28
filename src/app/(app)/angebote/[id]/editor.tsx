'use client';

import { CalendarDays, Check, RefreshCw, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useRef, useState, useTransition } from 'react';
import { LeaveGuard } from '../../../../components/leave-guard.tsx';
import { LivePaper } from '../../../../components/live-paper.tsx';
import type { DocumentEditing } from '../../../../server/documents/documents.ts';
import {
  type DocumentContent,
  type DocumentKind,
  type DocumentTemplate,
  kindLabels,
  limits,
  placeholders,
  startTexts,
  switchTexts,
  textKinds,
  textsOf,
} from '../../../../server/documents/model.ts';
import type { Taxation } from '../../../../server/taxation.ts';
import { adoptOrder, issueDocument, type Result, saveDraft } from '../actions.ts';
import { Select } from './item-row.tsx';
import { Positions } from './positions.tsx';

const tabs = {
  positions: 'Positionen',
  texts: 'Texte',
  settings: 'Angaben',
  preview: 'Vorschau',
};

interface Draft {
  content: DocumentContent;
  templateId: string | null;
  userId: string;
  validUntil: string | null;
}

const offline = {
  error: 'Das hat nicht geklappt. Prüf die Verbindung und versuch es noch einmal.',
};
const changeTexts = { added: 'kommt dazu', removed: 'fällt weg' };

export function DocumentEditor({
  document: loaded,
  templates,
  blockers,
  notes,
  shortages,
  editing,
}: {
  document: Draft & {
    id: string;
    kind: DocumentKind;
    title: string;
    revision: number;
    taxation: Taxation;
    differsFromCompany: boolean;
  };
  templates: DocumentTemplate[];
  blockers: string[];
  notes: string[];
  shortages: { name: string; missing: number }[];
  editing: DocumentEditing;
}) {
  const { id, kind, taxation } = loaded;
  const { services, scale, people, booked } = editing;
  const [draft, setDraft] = useState<Draft>({
    content: loaded.content,
    templateId: loaded.templateId,
    userId: loaded.userId,
    validUntil: loaded.validUntil,
  });
  const [saved, setSaved] = useState(draft);
  const [revision, setRevision] = useState(loaded.revision);
  const [tab, setTab] = useState<keyof typeof tabs>('positions');
  const [hasAdopted, setAdopted] = useState(false);
  const [message, setMessage] = useState<{ error?: string } | null>(null);
  const [isBusy, startWork] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);

  const hasPrices = kind !== 'delivery';
  const { content } = draft;
  const hasChanges = useMemo(
    () => draft !== saved && JSON.stringify(draft) !== JSON.stringify(saved),
    [draft, saved],
  );
  const request = useMemo(() => JSON.stringify({ id, ...draft }), [id, draft]);
  const templateOf = (templateId: string | null) =>
    templates.find((one) => one.id === templateId) ??
    templates.find((one) => one.isDefault) ??
    templates[0]!;
  const template = templateOf(draft.templateId);

  function change(next: Partial<Draft>) {
    setMessage(null);
    setDraft((before) => ({ ...before, ...next }));
  }
  const changeContent = (next: Partial<DocumentContent>) => {
    setMessage(null);
    setDraft((before) => ({ ...before, content: { ...before.content, ...next } }));
  };

  /** Liefert, ob der Stand im Editor jetzt gespeichert ist. */
  async function save(): Promise<boolean> {
    if (!hasChanges) return true;
    const sent = draft;
    const result: Result<{ revision: number }> = await saveDraft(id, revision, sent).catch(
      () => offline,
    );
    if ('error' in result) {
      setMessage({ error: result.error });
      return false;
    }
    setRevision(result.revision);
    setSaved(sent);
    setAdopted(false);
    setMessage({});
    return true;
  }

  function adopt() {
    startWork(async () => {
      const result: Result<{ content: DocumentContent }> = await adoptOrder(id, content).catch(
        () => offline,
      );
      if ('error' in result) setMessage({ error: result.error });
      else {
        changeContent(result.content);
        setAdopted(true);
      }
    });
  }

  function issue() {
    startWork(async () => {
      if (!(await save())) {
        dialog.current?.close();
        return;
      }
      const state = await issueDocument(id, {}, new FormData()).catch(() => ({
        errors: { form: offline.error },
      }));
      dialog.current?.close();
      if (state.errors) setMessage({ error: state.errors.form ?? Object.values(state.errors)[0] });
    });
  }

  const label = kindLabels[kind];
  const isMissingServices =
    hasPrices &&
    booked.people + booked.vehicles > 0 &&
    !content.groups.some((group) =>
      group.items.some((item) => item.source === null || item.source.type === 'service'),
    );
  return (
    <div className="doc-editor">
      <LeaveGuard isActive={hasChanges}>Deine Änderungen am Beleg gehen dabei verloren.</LeaveGuard>
      <div className="doc-bar">
        <div className="cs-filter doc-tabs" role="group" aria-label="Bereiche">
          {Object.entries(tabs).map(([key, name]) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === tab}
              onClick={() => setTab(key as keyof typeof tabs)}
            >
              {name}
            </button>
          ))}
        </div>
        <span className="doc-bar__state" role="status">
          {hasChanges ? (
            <span className="cs-small cs-muted">Nicht gespeichert</span>
          ) : (
            message &&
            !message.error && (
              <span className="cs-status cs-status--done">
                <Check className="cs-icon" aria-hidden />
                Gespeichert
              </span>
            )
          )}
        </span>
        <button
          type="button"
          className="cs-button cs-button--secondary"
          disabled={!hasChanges || isBusy}
          onClick={() => startWork(async () => void (await save()))}
        >
          Speichern
        </button>
        <button
          type="button"
          className="cs-button cs-button--primary"
          disabled={isBusy}
          onClick={() => dialog.current?.showModal()}
        >
          Fertigstellen
        </button>
      </div>
      <dialog ref={dialog} className="cs-dialog" aria-labelledby="issue-question">
        <h2 className="cs-title-2" id="issue-question">
          {label} fertigstellen?
        </h2>
        <p>
          Danach entsteht das PDF, und der Beleg lässt sich nicht mehr ändern. Für Änderungen legst
          du eine neue Version an.
        </p>
        {notes.length > 0 && (
          <ul className="doc-hints">
            {notes.map((note) => (
              <li key={note}>
                <TriangleAlert className="cs-icon app-warning" aria-hidden />
                {note}
              </li>
            ))}
          </ul>
        )}
        <div className="cs-dialog__actions">
          <button
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => dialog.current?.close()}
          >
            Abbrechen
          </button>
          <button
            type="button"
            className="cs-button cs-button--primary"
            disabled={isBusy}
            onClick={issue}
          >
            Fertigstellen
          </button>
        </div>
      </dialog>

      <div className="doc-notices">
        {message?.error && (
          <div className="cs-notice cs-notice--danger" role="alert">
            <TriangleAlert className="cs-icon" aria-hidden />
            <p className="cs-notice__text">{message.error}</p>
          </div>
        )}
        {editing.changes.length > 0 && !hasAdopted && (
          <div className="cs-notice">
            <RefreshCw className="cs-icon" aria-hidden />
            <div className="cs-notice__text">
              <p className="cs-strong">Der Auftrag hat sich geändert</p>
              <ul className="cs-small">
                {editing.changes.slice(0, 6).map((one, i) => (
                  <li key={i}>
                    {one.name}: {one.type === 'changed' ? one.text : changeTexts[one.type]}
                  </li>
                ))}
                {editing.changes.length > 6 && <li>und {editing.changes.length - 6} mehr</li>}
              </ul>
            </div>
            <button
              type="button"
              className="cs-button cs-button--secondary"
              disabled={isBusy}
              onClick={adopt}
            >
              Übernehmen
            </button>
          </div>
        )}
        {loaded.differsFromCompany && (
          <div className="cs-notice">
            <TriangleAlert className="cs-icon" aria-hidden />
            <p className="cs-notice__text">
              {taxation === 'standard'
                ? 'Dieser Beleg rechnet mit 19 % Umsatzsteuer, wie das angenommene Angebot. Eure Firma ist inzwischen auf Kleinunternehmer umgestellt.'
                : 'Dieser Beleg bleibt ohne Umsatzsteuer, wie das angenommene Angebot. Eure Firma rechnet inzwischen mit 19 %.'}
            </p>
          </div>
        )}
        {shortages.length > 0 && (
          <div className="cs-notice cs-notice--danger">
            <TriangleAlert className="cs-icon" aria-hidden />
            <p className="cs-notice__text">
              Für den Zeitraum fehlt:{' '}
              {shortages
                .slice(0, 4)
                .map((one) => `${one.missing} × ${one.name}`)
                .join(', ')}
              {shortages.length > 4 && ` und ${shortages.length - 4} mehr`}
            </p>
          </div>
        )}
        {isMissingServices && (
          <div className="cs-notice">
            <TriangleAlert className="cs-icon" aria-hidden />
            <p className="cs-notice__text">
              Am Auftrag eingeplant:{' '}
              {[
                booked.people > 0 &&
                  (booked.people === 1 ? '1 Person' : `${booked.people} Personen`),
                booked.vehicles > 0 &&
                  (booked.vehicles === 1 ? '1 Fahrzeug' : `${booked.vehicles} Fahrzeuge`),
              ]
                .filter(Boolean)
                .join(' und ')}
              . Im Beleg steht dafür noch keine Leistung.{' '}
              {services.length === 0 && (
                <Link className="app-link" href="/angebote/preisliste">
                  Preisliste anlegen
                </Link>
              )}
            </p>
          </div>
        )}
        {blockers.length > 0 && !hasChanges && (
          <p className="cs-small cs-muted">
            <span className="cs-strong">Zum Fertigstellen fehlt noch:</span> {blockers.join(' ')}
          </p>
        )}
      </div>

      <div className="doc-areas">
        <div className="doc-form">
          <section className="doc-panel doc-panel--settings" data-open={tab === 'settings'}>
            <h2 className="cs-title-2">Angaben</h2>
            <div className="doc-pairs">
              {kind === 'quote' && (
                <label className="cs-field cs-field--date">
                  <span className="cs-field__label">Gültig bis</span>
                  <span className="cs-datetime">
                    <input
                      className="cs-input"
                      type="date"
                      value={draft.validUntil ?? ''}
                      onChange={(event) => change({ validUntil: event.target.value || null })}
                    />
                    <CalendarDays className="cs-icon" aria-hidden />
                  </span>
                </label>
              )}
              <Select
                label="Ansprechpartner"
                value={draft.userId}
                options={people.map((one) => ({ value: one.id, label: one.name }))}
                onChange={(userId) => change({ userId })}
              />
              <Select
                label="Vorlage"
                value={template.id}
                options={templates.map((one) => ({ value: one.id, label: one.name }))}
                onChange={(templateId) =>
                  change({
                    templateId,
                    content: {
                      ...content,
                      texts: switchTexts(
                        content.texts,
                        kind,
                        template.texts,
                        templateOf(templateId).texts,
                      ),
                    },
                  })
                }
              />
            </div>
          </section>
          <section className="doc-panel" data-open={tab === 'positions'}>
            <h2 className="cs-title-2">Positionen</h2>
            <Positions
              content={content}
              hasPrices={hasPrices}
              services={services}
              scale={scale}
              taxation={taxation}
              onChange={changeContent}
            />
          </section>
          <section className="doc-panel" data-open={tab === 'texts'}>
            <h2 className="cs-title-2">Texte</h2>
            <div className="doc-texts">
              {textsOf(kind).map((one) => {
                const standard = startTexts(template.texts, kind)[one];
                return (
                  <div key={one} className="cs-field">
                    <label className="cs-field__label" htmlFor={`text-${one}`}>
                      {textKinds[one]}
                    </label>
                    <textarea
                      id={`text-${one}`}
                      className="cs-input app-textarea"
                      rows={one === 'payment' ? 3 : 6}
                      maxLength={limits.text}
                      value={content.texts[one]}
                      onChange={(event) =>
                        changeContent({ texts: { ...content.texts, [one]: event.target.value } })
                      }
                    />
                    {content.texts[one] !== standard && (
                      <button
                        type="button"
                        className="cs-button cs-button--quiet app-back"
                        onClick={() =>
                          changeContent({ texts: { ...content.texts, [one]: standard } })
                        }
                      >
                        Text der Vorlage nehmen
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <PlaceholderHint />
          </section>
        </div>
        <section className="doc-preview" data-open={tab === 'preview'} aria-label="Vorschau">
          <LivePaper request={request} label={`${label} ${loaded.title}`} />
        </section>
      </div>
    </div>
  );
}

export function PlaceholderHint() {
  return (
    <details className="doc-placeholders cs-small cs-muted">
      <summary>Platzhalter, die sich von selbst ausfüllen</summary>
      <ul>
        {Object.entries(placeholders).map(([name, label]) => (
          <li key={name}>
            <code>{`{${name}}`}</code> {label}
          </li>
        ))}
      </ul>
    </details>
  );
}
