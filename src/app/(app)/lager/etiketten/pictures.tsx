'use client';

import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import type { LabelTemplate } from '../../../../server/stock/label-model.ts';
import type { Label } from '../../../../server/stock/labels.ts';
import { dataOf, drawLabel, loadParts, type Sender, subjectOf } from './picture.ts';

export interface Pictures {
  labels: (Label & { url: string })[];
  sender: Sender;
  template: LabelTemplate;
}

/** Vorschau und Druckvorlage zugleich, ein Etikett je Seite. */
export function LabelPictures({ labels, sender, template }: Pictures) {
  const sheets = useRef<HTMLDivElement>(null);
  const [troubles, setTroubles] = useState<{ text: string; count: number }[]>([]);
  useEffect(() => {
    let isCurrent = true;
    void loadParts(sender.logoUrl).then((logo) => {
      if (!isCurrent) return;
      const counts = new Map<string, number>();
      sheets.current?.querySelectorAll('canvas').forEach((canvas, i) => {
        const { issues } = drawLabel(canvas, template, dataOf(labels[i]!, sender), logo);
        canvas.dataset.ready = 'true';
        for (const issue of issues.filter(({ level }) => level !== 'hint')) {
          const subject = subjectOf(issue, template);
          const text = subject ? `${subject}: ${issue.text}` : issue.text;
          counts.set(text, (counts.get(text) ?? 0) + 1);
        }
      });
      setTroubles([...counts].map(([text, count]) => ({ text, count })));
    });
    return () => {
      isCurrent = false;
    };
  }, [labels, sender, template]);
  const size = {
    '--label-width': template.width,
    '--label-height': template.height,
  } as CSSProperties;
  return (
    <div className="app-print-area">
      {troubles.length > 0 && (
        <div className="cs-notice cs-notice--warning app-noprint" role="status">
          <TriangleAlert className="cs-icon" aria-hidden />
          <div className="cs-notice__text">
            <p className="cs-strong">Mit dieser Vorlage passt nicht alles.</p>
            <ul>
              {troubles.slice(0, 4).map(({ text, count }) => (
                <li key={text}>
                  {text}
                  {labels.length > 1 && ` Betrifft ${count} von ${labels.length}.`}
                </li>
              ))}
            </ul>
          </div>
          <Link
            className="cs-button cs-button--secondary"
            href={`/lager/etiketten/vorlagen?vorlage=${template.id}`}
          >
            Vorlage anpassen
          </Link>
        </div>
      )}
      <div className="app-sheets" ref={sheets} style={size}>
        {labels.map((label) => (
          <div className="app-sheet app-sheet--picture" key={label.id}>
            <canvas
              className="app-label-picture"
              role="img"
              aria-label={`Etikett ${label.title}, ${label.detail}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
