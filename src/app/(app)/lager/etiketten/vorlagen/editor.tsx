'use client';

import { Check, Redo2, TriangleAlert, Undo2 } from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useReducer, useState, useTransition } from 'react';
import { flushSync } from 'react-dom';
import {
  type Block,
  type LabelSetup,
  type LabelTemplate,
  newBlock,
  textLimits,
} from '../../../../../server/stock/label-model.ts';
import { type Issue, loadParts, type Sender } from '../picture.ts';
import { saveSetup } from './actions.ts';
import { type BlockActions, BlockList, moveId, rowId } from './block-list.tsx';
import { LabelSettings } from './label-settings.tsx';
import { LeaveGuard } from '../../../../../components/leave-guard.tsx';
import { type Parts, Preview } from './preview.tsx';
import { samplesFor } from './samples.ts';
import { changesOf, editorReducer, isChanged, move, relocate, startState } from './setup-state.ts';
import { TemplateList } from './template-list.tsx';

const tabs = { blocks: 'Bausteine', label: 'Etikett', templates: 'Vorlagen' };

/** Vorläufig, bis die Datenbank eine vergibt. */
const newId = () => `neu-${Math.random().toString(36).slice(2, 12)}`;

export function LabelEditor({
  setup: loaded,
  firstId,
  sender,
  shortCode,
  address,
  canEditCompany,
}: {
  setup: LabelSetup;
  /** Diese Vorlage ist zuerst offen, sonst der Standard. */
  firstId: string | null;
  sender: Sender;
  shortCode: string;
  address: string;
  canEditCompany: boolean;
}) {
  const [state, dispatch] = useReducer(editorReducer, loaded, startState);
  const [currentId, setCurrentId] = useState(firstId);
  const [openId, setOpenId] = useState<string | null>(null);
  const [sampleIndex, setSampleIndex] = useState(0);
  const [tab, setTab] = useState<keyof typeof tabs>('blocks');
  const [showMargin, setShowMargin] = useState(false);
  const [parts, setParts] = useState<Parts>(null);
  const [message, setMessage] = useState<{ error?: string } | null>(null);
  const [isSaving, startSaving] = useTransition();
  const samples = useMemo(
    () => samplesFor(sender, shortCode, address),
    [sender, shortCode, address],
  );
  useEffect(() => {
    let isCurrent = true;
    void loadParts(sender.logoUrl).then((logo) => {
      if (isCurrent) setParts({ logo });
    });
    return () => {
      isCurrent = false;
    };
  }, [sender.logoUrl]);

  const { setup } = state;
  const { templates, sizes } = setup;
  const current =
    templates.find((one) => one.id === currentId) ??
    templates.find((one) => one.isDefault) ??
    templates[0]!;
  const { data } = samples[sampleIndex]!;
  const hasChanges = isChanged(state);

  function change(next: Partial<LabelSetup>, control?: string) {
    setMessage(null);
    dispatch({ type: 'change', setup: { ...setup, ...next }, control });
  }
  const changeCurrent = (next: Partial<LabelTemplate>, control?: string) =>
    change(
      { templates: templates.map((one) => (one === current ? { ...one, ...next } : one)) },
      control && `${current.id} ${control}`,
    );
  const changeBlock = (id: string, next: Partial<Block>, control?: string) =>
    changeCurrent(
      { blocks: current.blocks.map((one) => (one.id === id ? { ...one, ...next } : one)) },
      control && `${id} ${control}`,
    );

  /** Öffnet einen Baustein und holt ihn unter der Vorschau hervor. */
  function reveal(id: string) {
    flushSync(() => {
      setOpenId(id);
      setTab('blocks');
    });
    const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById(rowId(id))
      ?.scrollIntoView({ block: 'start', behavior: isCalm ? 'auto' : 'smooth' });
  }

  const blockActions: BlockActions = {
    open: setOpenId,
    add: (type) => {
      const block = newBlock(newId(), type);
      changeCurrent({ blocks: [...current.blocks, block] });
      reveal(block.id);
    },
    remove: (id) => changeCurrent({ blocks: current.blocks.filter((one) => one.id !== id) }),
    move: (id, by) => {
      flushSync(() => changeCurrent({ blocks: move(current.blocks, id, by) }));
      // In einem anderen Bereich ist es ein neuer Knopf, die Tastatur soll trotzdem weiter darauf stehen.
      document.getElementById(moveId(id, by))?.focus({ preventScroll: true });
    },
    change: (id, { place, ...next }, control) => {
      if (place) changeCurrent({ blocks: relocate(current.blocks, id, place) });
      else changeBlock(id, next, control);
    },
  };

  function applyFix({ id, fix }: Issue) {
    if (fix === 'add-code') blockActions.add('code');
    else if (fix === 'margin') changeCurrent({ margin: 1 });
    else if (fix && id) changeBlock(id, { size: fix.size });
  }

  function addCopy(template: LabelTemplate, name = template.name) {
    const copy = { ...template, id: newId(), name, isDefault: false, isCableDefault: false };
    change({ templates: [...templates, copy] });
    setCurrentId(copy.id);
  }

  function removeCurrent() {
    const others = templates.filter((one) => one !== current);
    change({
      templates: others.map((one, i) =>
        current.isDefault && i === 0 ? { ...one, isDefault: true } : one,
      ),
    });
    setCurrentId(others[0]!.id);
  }

  function save() {
    startSaving(async () => {
      const result = await saveSetup(changesOf(state)).catch(() => ({
        error: 'Das hat nicht geklappt. Prüf die Verbindung und versuch es noch einmal.',
      }));
      if (result.error !== undefined) {
        setMessage({ error: result.error });
        return;
      }
      const { ids } = result;
      dispatch({ type: 'saved', sent: setup, ids });
      setCurrentId(ids[current.id] ?? current.id);
      setMessage({});
    });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    // In Textfeldern nimmt der Browser selbst zurück, was getippt wurde.
    const { target } = event;
    if (target instanceof HTMLInputElement && !/^(range|checkbox)$/.test(target.type)) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    dispatch({ type: key === 'y' || event.shiftKey ? 'redo' : 'undo' });
  }

  return (
    <div className="label-editor" onKeyDown={onKeyDown}>
      <LeaveGuard isActive={hasChanges}>
        Deine Änderungen an den Vorlagen gehen dabei verloren.
      </LeaveGuard>
      <div className="label-editor__areas">
        <section className="label-stage" aria-label="Vorschau">
          <div className="label-stage__bar">
            <h2 className="cs-strong">{current.name || 'Ohne Namen'}</h2>
            <button
              type="button"
              className="cs-button cs-button--icon cs-button--quiet"
              aria-label="Rückgängig"
              disabled={state.past.length === 0}
              onClick={() => dispatch({ type: 'undo' })}
            >
              <Undo2 className="cs-icon" aria-hidden />
            </button>
            <button
              type="button"
              className="cs-button cs-button--icon cs-button--quiet"
              aria-label="Wiederholen"
              disabled={state.future.length === 0}
              onClick={() => dispatch({ type: 'redo' })}
            >
              <Redo2 className="cs-icon" aria-hidden />
            </button>
            <button
              type="button"
              className="cs-button cs-button--primary"
              disabled={!hasChanges || isSaving}
              onClick={save}
            >
              Speichern
            </button>
          </div>
          <div className="label-stage__message" role="status">
            {message && !message.error && !hasChanges && (
              <span className="cs-status cs-status--done">
                <Check className="cs-icon" aria-hidden />
                Gespeichert
              </span>
            )}
          </div>
          {message?.error && (
            <div className="cs-notice cs-notice--danger" role="alert">
              <TriangleAlert className="cs-icon" aria-hidden />
              <p className="cs-notice__text">{message.error}</p>
            </div>
          )}
          <Preview
            template={current}
            data={data}
            parts={parts}
            openId={openId}
            showMargin={showMargin}
            onOpen={reveal}
            onFix={applyFix}
          />
          <div className="label-samples">
            <span className="cs-small cs-muted" id="samples-label">
              Ausprobieren mit
            </span>
            <div className="cs-filter" role="group" aria-labelledby="samples-label">
              {samples.map(({ name }, i) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={i === sampleIndex}
                  onClick={() => setSampleIndex(i)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        </section>
        <div className="cs-filter label-tabs" role="group" aria-label="Bereiche">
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
        <section className="label-panel label-panel--templates" data-open={tab === 'templates'}>
          <TemplateList
            templates={templates}
            current={current}
            data={samples[0]!.data}
            parts={parts}
            onChoose={setCurrentId}
            onCopy={() => addCopy(current, `${current.name}, Kopie`.slice(0, textLimits.name))}
            onAdd={addCopy}
            onMakeDefault={(flag) =>
              change({
                templates: templates.map((one) => ({ ...one, [flag]: one === current })),
              })
            }
            onRemove={removeCurrent}
          />
        </section>
        <section className="label-panel label-panel--label" data-open={tab === 'label'}>
          <LabelSettings
            template={current}
            sizes={sizes}
            onChange={changeCurrent}
            onAddSize={({ name, width, height }) =>
              change({
                sizes: [...sizes, { id: newId(), name, width, height }],
                templates: templates.map((one) =>
                  one === current ? { ...one, width, height } : one,
                ),
              })
            }
            onRemoveSize={(id) => change({ sizes: sizes.filter((one) => one.id !== id) })}
            onMargin={setShowMargin}
          />
        </section>
        <section className="label-panel label-panel--blocks" data-open={tab === 'blocks'}>
          <BlockList
            blocks={current.blocks}
            data={data}
            hasLogo={parts?.logo !== null}
            openId={openId}
            canEditCompany={canEditCompany}
            actions={blockActions}
          />
        </section>
      </div>
    </div>
  );
}
