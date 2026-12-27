'use client';

import { Info, TriangleAlert } from 'lucide-react';
import { type CSSProperties, useEffect, useMemo, useRef } from 'react';
import { kindOf, type LabelTemplate } from '../../../../../server/stock/label-model.ts';
import { measures } from '../formats.ts';
import { drawLabel, type Issue, type LabelData, subjectOf } from '../picture.ts';

/** Was vor dem Zeichnen geladen wurde. null: Es lädt noch. */
export type Parts = { logo: HTMLImageElement | null } | null;

/** Was fehlt oder nicht lesbar ist, zuerst. */
const severity = { danger: 0, warning: 1, hint: 2 };
const bySeverity = (a: Issue, b: Issue) => severity[a.level] - severity[b.level];

const ratio = ({ width, height }: LabelTemplate) =>
  ({ '--label-width': width, '--label-height': height }) as CSSProperties;

/** Das Etikett in groß. Ein Klick auf einen Baustein öffnet seine Einstellungen. */
export function Preview({
  template,
  data,
  parts,
  openId,
  showMargin,
  onOpen,
  onFix,
}: {
  template: LabelTemplate;
  data: LabelData;
  parts: Parts;
  openId: string | null;
  showMargin: boolean;
  onOpen: (id: string) => void;
  onFix: (issue: Issue) => void;
}) {
  const drawing = useMemo(() => {
    if (!parts) return null;
    const source = document.createElement('canvas');
    return { source, ...drawLabel(source, template, data, parts.logo) };
  }, [template, data, parts]);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!drawing || !canvas.current) return;
    canvas.current.width = drawing.source.width;
    canvas.current.height = drawing.source.height;
    canvas.current.getContext('2d')!.drawImage(drawing.source, 0, 0);
    canvas.current.dataset.ready = 'true';
  }, [drawing]);
  const percent = (value: number, whole: number) => `${(value / whole) * 100}%`;
  return (
    <>
      <div className="label-paper" style={ratio(template)}>
        <canvas ref={canvas} role="img" aria-label="Vorschau des Etiketts" />
        {drawing?.boxes.map(({ id, x, y, width, height }) => {
          const block = template.blocks.find((one) => one.id === id)!;
          return (
            <button
              key={id}
              type="button"
              className="label-box"
              aria-pressed={id === openId}
              aria-label={`${kindOf(block.type).name} bearbeiten`}
              onClick={() => onOpen(id)}
              style={{
                left: percent(x, template.width),
                top: percent(y, template.height),
                width: percent(width, template.width),
                height: percent(height, template.height),
              }}
            />
          );
        })}
        {showMargin && (
          <i
            className="label-margin"
            style={{
              inset: `${percent(template.margin, template.height)} ${percent(template.margin, template.width)}`,
            }}
          />
        )}
      </div>
      <p className="label-size cs-small cs-muted">
        {measures(template)}, gezeigt in den Druckpunkten eines Druckers mit {template.dpi} dpi
      </p>
      <div className="label-issues" role="status">
        {drawing?.issues
          .toSorted(bySeverity)
          .slice(0, 2)
          .map((issue) => {
            const subject = subjectOf(issue, template);
            return (
              <div
                className={
                  issue.level === 'hint' ? 'cs-notice' : `cs-notice cs-notice--${issue.level}`
                }
                key={`${issue.id} ${issue.text}`}
              >
                {issue.level === 'hint' ? (
                  <Info className="cs-icon" aria-hidden />
                ) : (
                  <TriangleAlert className="cs-icon" aria-hidden />
                )}
                <p className="cs-notice__text">
                  {subject && <strong>{subject}: </strong>}
                  {issue.text}
                </p>
                {issue.fix && (
                  <button
                    type="button"
                    className="cs-button cs-button--secondary"
                    onClick={() => onFix(issue)}
                  >
                    {issue.fix === 'add-code'
                      ? 'QR-Code hinzufügen'
                      : issue.fix === 'margin'
                        ? 'Rand auf 1 mm'
                        : `Auf ${issue.fix.size.toLocaleString('de-DE')} mm vergrößern`}
                  </button>
                )}
              </div>
            );
          })}
      </div>
    </>
  );
}

/** Kleines Bild in der Liste der Vorlagen. */
export function Thumbnail({
  template,
  data,
  parts,
}: {
  template: LabelTemplate;
  data: LabelData;
  parts: Parts;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (parts && canvas.current) drawLabel(canvas.current, template, data, parts.logo);
  }, [template, data, parts]);
  return <canvas className="label-thumbnail" ref={canvas} style={ratio(template)} aria-hidden />;
}
