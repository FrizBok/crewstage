'use client';

import { Check, TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { Amount, Check as Switch, Choice, TextInput } from '../../../../../components/controls.tsx';
import { LeaveGuard } from '../../../../../components/leave-guard.tsx';
import { LivePaper } from '../../../../../components/live-paper.tsx';
import { contrast } from '../../../../../server/documents/colors.ts';
import {
  type DocumentKind,
  documentKinds,
  type DocumentTemplate,
  fonts,
  fontSizes,
  kindLabels,
  type Layout,
  type LayoutColumn,
  layoutColumns,
  type LayoutPart,
  layoutParts,
  limits,
  logoHeights,
  looks,
  sides,
  type TemplateTexts,
  textKinds,
} from '../../../../../server/documents/model.ts';
import { LogoForm } from '../../../einstellungen/firma/forms.tsx';
import { NumberInput } from '../../[id]/number-input.tsx';
import { PlaceholderHint } from '../../[id]/editor.tsx';
import { Select } from '../../[id]/item-row.tsx';
import { type Result, saveTemplate } from '../../actions.ts';

const tabs = { look: 'Aussehen', parts: 'Inhalt', texts: 'Texte', preview: 'Vorschau' };
const shortKinds: Record<DocumentKind, string> = {
  quote: 'Angebot',
  confirmation: 'Bestätigung',
  delivery: 'Lieferschein',
};
const swatches = ['#00707a', '#1f4e9c', '#5b3aa0', '#a3264b', '#b4431a', '#2f6b34', '#1a2233'];

const entries = <T extends string>(options: Record<T, string>) =>
  Object.entries(options) as [T, string][];

export function TemplateEditor({
  id,
  template: loaded,
  logoUrl,
}: {
  /** null: Sie entsteht beim ersten Speichern. */
  id: string | null;
  template: DocumentTemplate;
  logoUrl: string | null;
}) {
  const router = useRouter();
  const [template, setTemplate] = useState(loaded);
  const [saved, setSaved] = useState(loaded);
  const [tab, setTab] = useState<keyof typeof tabs>('look');
  const [kind, setKind] = useState<DocumentKind>('quote');
  const [message, setMessage] = useState<{ error?: string } | null>(null);
  const [isSaving, startSaving] = useTransition();
  const { layout, texts } = template;
  const hasChanges = useMemo(
    () => JSON.stringify(template) !== JSON.stringify(saved),
    [template, saved],
  );
  // Beim Tippen eines neuen Namens ist er kurz leer, die Vorschau braucht ihn nicht. Mit dem Logo in
  // der Anfrage lädt sie neu, sobald es ein anderes gibt.
  const request = useMemo(
    () => JSON.stringify({ kind, template: { ...template, name: 'Vorschau' }, logoUrl }),
    [kind, template, logoUrl],
  );

  function change(next: Partial<DocumentTemplate>) {
    setMessage(null);
    setTemplate((before) => ({ ...before, ...next }));
  }
  const changeLayout = (next: Partial<Layout>) => change({ layout: { ...layout, ...next } });
  const changeTexts = (next: Partial<TemplateTexts>) => change({ texts: { ...texts, ...next } });

  function save() {
    startSaving(async () => {
      const sent = template;
      const result: Result<{ id: string }> = await saveTemplate(id, sent).catch(() => ({
        error: 'Das hat nicht geklappt. Prüf die Verbindung und versuch es noch einmal.',
      }));
      if ('error' in result) {
        setMessage({ error: result.error });
        return;
      }
      setSaved(sent);
      setMessage({});
      if (result.id !== id) router.replace(`/angebote/vorlagen/${result.id}`);
    });
  }

  return (
    <div className="doc-editor">
      <LeaveGuard isActive={hasChanges}>
        Deine Änderungen an der Vorlage gehen dabei verloren.
      </LeaveGuard>
      <div className="doc-bar">
        <div className="cs-filter doc-tabs" role="group" aria-label="Bereiche">
          {entries(tabs).map(([key, name]) => (
            <button key={key} type="button" aria-pressed={key === tab} onClick={() => setTab(key)}>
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
          className="cs-button cs-button--primary"
          disabled={isSaving || (!hasChanges && id !== null)}
          onClick={save}
        >
          Speichern
        </button>
      </div>
      <div className="doc-notices">
        {message?.error && (
          <div className="cs-notice cs-notice--danger" role="alert">
            <TriangleAlert className="cs-icon" aria-hidden />
            <p className="cs-notice__text">{message.error}</p>
          </div>
        )}
      </div>
      <div className="doc-areas doc-areas--template">
        <div className="doc-form">
          <section className="doc-panel" data-open={tab === 'look'}>
            <h2 className="cs-title-2">Aussehen</h2>
            <div className="doc-two">
              <TextInput
                label="Name der Vorlage"
                value={template.name}
                maxLength={60}
                onChange={(name) => change({ name })}
              />
              <Select
                label="Schrift"
                value={layout.font}
                options={entries(fonts).map(([value, label]) => ({ value, label }))}
                onChange={(font) => changeLayout({ font: font as Layout['font'] })}
              />
              <Colour
                label="Farbe"
                value={layout.accent}
                hint={
                  contrast(layout.accent, '#ffffff') < 4.5 &&
                  'Zu hell für Schrift auf Weiß. Überschriften nehmen deshalb die Schriftfarbe.'
                }
                onChange={(accent) => changeLayout({ accent })}
              />
              <Colour
                label="Schriftfarbe"
                value={layout.ink}
                hint={contrast(layout.ink, '#ffffff') < 4.5 && 'Auf Weiß schlecht zu lesen.'}
                onChange={(ink) => changeLayout({ ink })}
              />
              <Choice
                label="Stil"
                value={layout.look}
                options={entries(looks)}
                onChange={(look) => changeLayout({ look })}
              />
              <Choice
                label="Schriftgröße"
                value={layout.fontSize}
                options={entries(fontSizes)}
                onChange={(fontSize) => changeLayout({ fontSize })}
              />
            </div>
            <Switch
              label="Standard für neue Belege"
              isOn={template.isDefault}
              onChange={(isDefault) => change({ isDefault })}
            />
          </section>
          <section className="doc-panel" data-open={tab === 'look'}>
            <h2 className="cs-title-2">Logo</h2>
            <LogoForm logoUrl={logoUrl} />
            <Switch
              label="Logo auf dem Beleg zeigen, sonst steht dort der Firmenname"
              isOn={layout.hasLogo}
              onChange={(hasLogo) => changeLayout({ hasLogo })}
            />
            <div className="doc-two">
              <Choice
                label={layout.hasLogo && logoUrl ? 'Logo steht' : 'Firmenname steht'}
                value={layout.logoSide}
                options={entries(sides)}
                onChange={(logoSide) => changeLayout({ logoSide })}
              />
              {layout.hasLogo && (
                <Amount
                  label="Höhe des Logos"
                  value={layout.logoHeight}
                  range={logoHeights}
                  unit="mm"
                  onChange={(logoHeight) => changeLayout({ logoHeight })}
                />
              )}
            </div>
          </section>
          <section className="doc-panel" data-open={tab === 'parts'}>
            <h2 className="cs-title-2">Was auf dem Beleg steht</h2>
            <div className="doc-switches">
              {entries(layoutParts).map(([part, label]) => (
                <Switch
                  key={part}
                  label={label}
                  isOn={layout.parts[part]}
                  onChange={(isOn) =>
                    changeLayout({
                      parts: { ...layout.parts, [part]: isOn } as Record<LayoutPart, boolean>,
                    })
                  }
                />
              ))}
            </div>
            <h3 className="cs-strong">Spalten</h3>
            <div className="doc-switches">
              {entries(layoutColumns).map(([column, label]) => (
                <Switch
                  key={column}
                  label={label}
                  isOn={layout.columns[column]}
                  onChange={(isOn) =>
                    changeLayout({
                      columns: { ...layout.columns, [column]: isOn } as Record<
                        LayoutColumn,
                        boolean
                      >,
                    })
                  }
                />
              ))}
            </div>
            <p className="cs-small cs-muted app-text">
              Bezeichnung und Menge stehen immer da, Rabatt nur, wenn es einen gibt. Ohne
              Gesamtpreis je Position zeigt der Beleg die Summe jeder Gruppe. Auf dem Lieferschein
              stehen nie Preise. Der Hinweis für Kleinunternehmer lässt sich nicht abschalten.
            </p>
          </section>
          <section className="doc-panel" data-open={tab === 'texts'}>
            <div className="cs-bar">
              <h2 className="cs-title-2">Texte</h2>
              <KindFilter label="Texte für" value={kind} onChange={setKind} />
            </div>
            <div className="doc-texts">
              {(['intro', 'closing'] as const).map((one) => (
                <TextArea
                  key={`${one}${kind}`}
                  label={`${textKinds[one]}, ${kindLabels[kind]}`}
                  value={texts[one][kind]}
                  onChange={(text) => changeTexts({ [one]: { ...texts[one], [kind]: text } })}
                />
              ))}
              {kind !== 'delivery' &&
                (['payment', 'terms'] as const).map((one) => (
                  <TextArea
                    key={one}
                    label={textKinds[one]}
                    hint="Gilt für Angebot und Auftragsbestätigung."
                    value={texts[one]}
                    onChange={(text) => changeTexts({ [one]: text })}
                  />
                ))}
            </div>
            <PlaceholderHint />
            {kind === 'quote' && (
              <div className="doc-pairs">
                <NumberInput
                  label="Angebot gilt, Tage"
                  value={template.validDays}
                  max={365}
                  isWhole
                  onChange={(next) => change({ validDays: Math.max(1, next ?? 1) })}
                />
              </div>
            )}
          </section>
        </div>
        <section className="doc-preview" data-open={tab === 'preview'} aria-label="Vorschau">
          <KindFilter label="Vorschau für" value={kind} onChange={setKind} />
          <LivePaper request={request} label={`Beispiel ${kindLabels[kind]}`} />
        </section>
      </div>
    </div>
  );
}

function KindFilter({
  label,
  value,
  onChange,
}: {
  label: string;
  value: DocumentKind;
  onChange: (kind: DocumentKind) => void;
}) {
  return (
    <div className="cs-filter" role="group" aria-label={label}>
      {documentKinds.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={kind === value}
          onClick={() => onChange(kind)}
        >
          {shortKinds[kind]}
        </button>
      ))}
    </div>
  );
}

function Colour({
  label,
  value,
  hint,
  onChange,
}: {
  label: string;
  value: string;
  hint?: string | false;
  onChange: (color: string) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div className="cs-field" role="group" aria-label={label}>
      <span className="cs-field__label">{label}</span>
      <div className="doc-colour">
        <input
          type="color"
          aria-label={`${label} auswählen`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <input
          className="cs-input"
          aria-label={`${label} als Code`}
          autoComplete="off"
          spellCheck={false}
          maxLength={7}
          value={typed ?? value}
          onChange={(event) => {
            const text = event.target.value.trim();
            setTyped(text);
            const color = text.startsWith('#') ? text : `#${text}`;
            if (/^#[0-9a-f]{6}$/i.test(color)) onChange(color.toLowerCase());
          }}
          onBlur={() => setTyped(null)}
        />
      </div>
      <div className="doc-swatches">
        {swatches.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={`${label} ${color}`}
            aria-pressed={color === value}
            style={{ background: color }}
            onClick={() => onChange(color)}
          />
        ))}
      </div>
      {hint && <span className="cs-field__hint">{hint}</span>}
    </div>
  );
}

function TextArea({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (text: string) => void;
}) {
  return (
    <label className="cs-field">
      <span className="cs-field__label">{label}</span>
      <textarea
        className="cs-input app-textarea"
        rows={6}
        maxLength={limits.text}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && <span className="cs-field__hint">{hint}</span>}
    </label>
  );
}
