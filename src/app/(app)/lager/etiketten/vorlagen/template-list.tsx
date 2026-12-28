'use client';

import { Cable, Copy, Plus, Star, Trash2 } from 'lucide-react';
import { type LabelTemplate, startTemplates } from '../../../../../server/stock/label-model.ts';
import { measures } from '../formats.ts';
import type { LabelData } from '../picture.ts';
import { type Parts, Thumbnail } from './preview.tsx';

export function TemplateList({
  templates,
  current,
  data,
  parts,
  onChoose,
  onCopy,
  onAdd,
  onMakeDefault,
  onRemove,
}: {
  templates: LabelTemplate[];
  current: LabelTemplate;
  data: LabelData;
  parts: Parts;
  onChoose: (id: string) => void;
  onCopy: () => void;
  /** Nimmt eine mitgelieferte Vorlage dazu. */
  onAdd: (template: LabelTemplate) => void;
  onMakeDefault: (flag: 'isDefault' | 'isCableDefault') => void;
  onRemove: () => void;
}) {
  // Wer eine mitgelieferte Vorlage umgebaut hat, bekommt hier das Original wieder.
  const designOf = ({ width, height, blocks }: LabelTemplate) =>
    // Die Datenbank gibt die Angaben in anderer Reihenfolge zurück.
    JSON.stringify([width, height, blocks.map((block) => Object.entries(block).sort())]);
  const more = startTemplates.filter(
    (one) => !templates.some((other) => designOf(other) === designOf(one)),
  );
  return (
    <>
      <h2 className="cs-title-2">Vorlagen</h2>
      <ul className="label-templates">
        {templates.map((template) => (
          <li key={template.id}>
            <button
              type="button"
              className="label-template"
              aria-pressed={template === current}
              onClick={() => onChoose(template.id)}
            >
              <Thumbnail template={template} data={data} parts={parts} />
              <span>
                <span className="cs-strong">{template.name || 'Ohne Namen'}</span>
                <span className="cs-small cs-muted">
                  {measures(template)}
                  {template.isDefault && ', Standard'}
                  {template.isCableDefault && ', Standard für Kabel'}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="app-actions">
        <button type="button" className="cs-button cs-button--secondary" onClick={onCopy}>
          <Copy className="cs-icon" aria-hidden />
          Als Kopie
        </button>
        {!current.isDefault && (
          <button
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => onMakeDefault('isDefault')}
          >
            <Star className="cs-icon" aria-hidden />
            Als Standard
          </button>
        )}
        {!current.isCableDefault && (
          <button
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => onMakeDefault('isCableDefault')}
          >
            <Cable className="cs-icon" aria-hidden />
            Als Standard für Kabel
          </button>
        )}
        {templates.length > 1 && (
          <button type="button" className="cs-button cs-button--quiet" onClick={onRemove}>
            <Trash2 className="cs-icon" aria-hidden />
            Löschen
          </button>
        )}
      </div>
      {more.length > 0 && (
        <div className="label-setting">
          <h3 className="cs-field__label">Fertige Vorlagen</h3>
          <div className="label-sizes">
            {more.map((template) => (
              <button
                key={template.id}
                type="button"
                className="cs-button cs-button--secondary"
                onClick={() => onAdd(template)}
              >
                <Plus className="cs-icon" aria-hidden />
                {template.name}, {measures(template)}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
