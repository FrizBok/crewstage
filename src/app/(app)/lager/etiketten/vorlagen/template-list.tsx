'use client';

import { Copy, Star, Trash2 } from 'lucide-react';
import type { LabelTemplate } from '../../../../../server/stock/label-model.ts';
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
  onMakeDefault,
  onRemove,
}: {
  templates: LabelTemplate[];
  current: LabelTemplate;
  data: LabelData;
  parts: Parts;
  onChoose: (id: string) => void;
  onCopy: () => void;
  onMakeDefault: () => void;
  onRemove: () => void;
}) {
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
          <button type="button" className="cs-button cs-button--secondary" onClick={onMakeDefault}>
            <Star className="cs-icon" aria-hidden />
            Als Standard
          </button>
        )}
        {templates.length > 1 && (
          <button type="button" className="cs-button cs-button--quiet" onClick={onRemove}>
            <Trash2 className="cs-icon" aria-hidden />
            Löschen
          </button>
        )}
      </div>
    </>
  );
}
