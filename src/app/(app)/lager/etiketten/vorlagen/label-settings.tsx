'use client';

import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';
import {
  type LabelSize,
  type LabelTemplate,
  marginRange,
  sideRange,
  textLimits,
} from '../../../../../server/stock/label-model.ts';
import { measures } from '../formats.ts';
import { Amount, Choice, TextInput } from '../../../../../components/controls.tsx';

const usual = [
  [50, 30],
  [40, 30],
  [40, 20],
  [30, 15],
  [62, 29],
  [70, 37],
  [50, 80],
] as const;

type Size = Pick<LabelTemplate, 'width' | 'height'>;
const isSame = (a: Size, b: Size) => a.width === b.width && a.height === b.height;

export function LabelSettings({
  template,
  sizes,
  onChange,
  onAddSize,
  onRemoveSize,
  onMargin,
}: {
  template: LabelTemplate;
  sizes: LabelSize[];
  onChange: (change: Partial<LabelTemplate>, control?: string) => void;
  onAddSize: (size: Omit<LabelSize, 'id'>) => void;
  onRemoveSize: (id: string) => void;
  /** Solange am Rand gedreht wird, zeigt ihn die Vorschau. */
  onMargin: (isActive: boolean) => void;
}) {
  const [isAdding, setIsAdding] = useState(false);
  return (
    <>
      <h2 className="cs-title-2">Etikett</h2>
      <TextInput
        label="Name der Vorlage"
        value={template.name}
        maxLength={textLimits.name}
        onChange={(name) => onChange({ name }, 'name')}
      />
      <div className="label-setting">
        <h3 className="cs-field__label">Übliche Größen</h3>
        <div className="label-sizes">
          {usual.map(([width, height]) => (
            <button
              key={`${width} ${height}`}
              type="button"
              className="cs-button cs-button--secondary"
              aria-pressed={isSame(template, { width, height })}
              onClick={() => onChange({ width, height })}
            >
              {width} × {height}
            </button>
          ))}
        </div>
      </div>
      <div className="label-setting">
        <h3 className="cs-field__label">Eigene Größen</h3>
        {sizes.length > 0 && (
          <ul className="label-own">
            {sizes.map(({ id, name, width, height }) => (
              <li key={id}>
                <button
                  type="button"
                  className="label-own__pick"
                  aria-pressed={isSame(template, { width, height })}
                  onClick={() => onChange({ width, height })}
                >
                  <span className="cs-strong">{name}</span>
                  <span className="cs-small cs-muted">{measures({ width, height })}</span>
                </button>
                <button
                  type="button"
                  className="cs-button cs-button--icon cs-button--quiet"
                  aria-label={`Größe ${name} löschen`}
                  onClick={() => onRemoveSize(id)}
                >
                  <Trash2 className="cs-icon" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        {isAdding ? (
          <NewSize
            start={template}
            onAdd={(size) => {
              onAddSize(size);
              setIsAdding(false);
            }}
            onCancel={() => setIsAdding(false)}
          />
        ) : (
          <>
            {sizes.length === 0 && (
              <p className="cs-small cs-muted">
                Noch keine. Leg an, was auf der Packung eurer Etiketten steht.
              </p>
            )}
            <div>
              <button
                type="button"
                className="cs-button cs-button--secondary"
                onClick={() => setIsAdding(true)}
              >
                <Plus className="cs-icon" aria-hidden />
                Eigene Größe anlegen
              </button>
            </div>
          </>
        )}
      </div>
      <Amount
        label="Breite"
        value={template.width}
        range={sideRange}
        unit="mm"
        onChange={(width, isStep) => onChange({ width }, isStep ? undefined : 'width')}
      />
      <Amount
        label="Höhe"
        value={template.height}
        range={sideRange}
        unit="mm"
        onChange={(height, isStep) => onChange({ height }, isStep ? undefined : 'height')}
      />
      <Amount
        label="Rand"
        value={template.margin}
        range={marginRange}
        unit="mm"
        onChange={(margin, isStep) => onChange({ margin }, isStep ? undefined : 'margin')}
        onActive={onMargin}
      />
      <Choice
        label="Drucker"
        value={template.dpi}
        options={[
          [203, '203 dpi'],
          [300, '300 dpi'],
        ]}
        onChange={(dpi) => onChange({ dpi })}
      />
    </>
  );
}

function NewSize({
  start,
  onAdd,
  onCancel,
}: {
  start: Size;
  onAdd: (size: Omit<LabelSize, 'id'>) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState({
    name: '',
    width: start.width.toLocaleString('de-DE'),
    height: start.height.toLocaleString('de-DE'),
  });
  const [wrong, setWrong] = useState<'width' | 'height' | null>(null);
  const [min, max] = sideRange;

  function add() {
    const [width, height] = [values.width, values.height].map(
      (text) => Math.round(Number(text.trim().replace(',', '.')) * 10) / 10,
    ) as [number, number];
    const isWrong = (side: number) => !(side >= min && side <= max);
    const field = isWrong(width) ? 'width' : isWrong(height) ? 'height' : null;
    setWrong(field);
    if (field) {
      document.getElementById(`size-${field}`)?.focus();
      return;
    }
    onAdd({ name: values.name.trim() || measures({ width, height }), width, height });
  }

  const field = (key: keyof typeof values) => ({
    id: `size-${key}`,
    className: 'cs-input',
    value: values[key],
    autoComplete: 'off',
    onChange: (event: { target: { value: string } }) =>
      setValues({ ...values, [key]: event.target.value }),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter') add();
    },
  });
  const side = (key: 'width' | 'height') => ({
    ...field(key),
    inputMode: 'decimal' as const,
    maxLength: 5,
    'aria-invalid': wrong === key || undefined,
    'aria-describedby': wrong === key ? 'size-error' : undefined,
  });
  return (
    <div className="label-new-size">
      <label className="cs-field">
        <span className="cs-field__label">Name</span>
        <input {...field('name')} maxLength={textLimits.name} placeholder="Kabelrolle" autoFocus />
      </label>
      <div className="label-new-size__sides">
        <label className="cs-field">
          <span className="cs-field__label">Breite in mm</span>
          <input {...side('width')} />
        </label>
        <label className="cs-field">
          <span className="cs-field__label">Höhe in mm</span>
          <input {...side('height')} />
        </label>
      </div>
      {wrong && (
        <p className="cs-field__error" id="size-error" role="alert">
          <TriangleAlert className="cs-icon" aria-hidden />
          Trag ein Maß von {min} bis {max} mm ein.
        </p>
      )}
      <div className="app-actions">
        <button type="button" className="cs-button cs-button--secondary" onClick={add}>
          Größe anlegen
        </button>
        <button type="button" className="cs-button cs-button--quiet" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </div>
  );
}
