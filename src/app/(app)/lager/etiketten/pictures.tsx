'use client';

import { useEffect, useRef } from 'react';
import { drawLabel, loadParts, type PictureLabel, type Sender } from './picture.ts';

/** Vorschau und Druckvorlage zugleich, ein Etikett je Seite. */
export function LabelPictures({
  labels,
  sender,
  dpi,
}: {
  labels: PictureLabel[];
  sender: Sender;
  dpi: number;
}) {
  const sheets = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let isCurrent = true;
    void loadParts(sender).then((logo) => {
      if (!isCurrent) return;
      sheets.current?.querySelectorAll('canvas').forEach((canvas, i) => {
        drawLabel(canvas, labels[i]!, sender, logo, dpi);
        canvas.dataset.ready = 'true';
      });
    });
    return () => {
      isCurrent = false;
    };
  }, [labels, sender, dpi]);
  return (
    <div className="app-sheets" ref={sheets}>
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
  );
}
