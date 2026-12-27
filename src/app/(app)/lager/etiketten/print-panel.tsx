'use client';

import { Check, ImageDown, Printer } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';
import { SelectField, TextField } from '../../../../components/fields.tsx';
import { markPrinted } from './actions.ts';
import { type FormatName, formats } from './formats.ts';
import { drawLabel, loadParts, type PictureLabel, type Sender } from './picture.ts';

export function PrintPanel({
  ids,
  format,
  first,
  pictures,
}: {
  /** Was nach dem Drucken als erledigt gilt. */
  ids: string[];
  format: FormatName;
  first: number;
  /** Nur bei Formaten, die CrewStage selbst Punkt für Punkt zeichnet. */
  pictures: { labels: PictureLabel[]; sender: Sender; dpi: number } | null;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [wasPrinted, setWasPrinted] = useState(false);
  const [isPending, startTransition] = useTransition();
  const show = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(name, value);
    startTransition(() => router.replace(`${path}?${next}`, { scroll: false }));
  };
  return (
    <>
      <div className="app-form">
        <SelectField
          name="format"
          label="Etiketten"
          defaultValue={format}
          options={Object.entries(formats).map(([value, { name }]) => ({ value, label: name }))}
          onChange={(event) => show('format', event.target.value)}
        />
        {format === 'bogen' && (
          <TextField
            key={first}
            name="ab"
            label="Erstes freies Etikett auf dem Bogen"
            type="number"
            min={1}
            max={formats.bogen.perPage}
            hint="Gezählt von links nach rechts. Bei einem neuen Bogen ist es die 1."
            defaultValue={first}
            onBlur={(event) => show('ab', event.target.value)}
          />
        )}
      </div>
      <div className="app-actions">
        <button
          type="button"
          className="cs-button cs-button--primary"
          disabled={isPending}
          onClick={() => {
            print();
            setWasPrinted(true);
          }}
        >
          <Printer className="cs-icon" aria-hidden />
          Drucken
        </button>
        {pictures && (
          <button
            type="button"
            className="cs-button cs-button--secondary"
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                if (await handOver(await filesOf(pictures))) setWasPrinted(true);
              })
            }
          >
            <ImageDown className="cs-icon" aria-hidden />
            Als Bild
          </button>
        )}
      </div>
      <p className="cs-small cs-muted">
        Stell im Druckfenster „Tatsächliche Größe“ oder 100 % ein, ohne Ränder.
        {pictures &&
          ' Druckst du über die App des Druckers, nimm „Als Bild“ und füg das Bild dort auf einem Etikett von 50 × 30 mm ein.'}
      </p>
      {wasPrinted && ids.length > 0 && (
        <div className="cs-notice" role="status">
          <p className="cs-notice__text cs-strong">Sind die Etiketten richtig herausgekommen?</p>
          <button
            type="button"
            className="cs-button cs-button--secondary"
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                await markPrinted(ids);
                setWasPrinted(false);
              })
            }
          >
            <Check className="cs-icon" aria-hidden />
            Ja, als gedruckt abhaken
          </button>
        </div>
      )}
    </>
  );
}

async function filesOf({
  labels,
  sender,
  dpi,
}: {
  labels: PictureLabel[];
  sender: Sender;
  dpi: number;
}): Promise<File[]> {
  const logo = await loadParts(sender);
  return Promise.all(
    labels.map(async (label) => {
      const canvas = document.createElement('canvas');
      drawLabel(canvas, label, sender, logo, dpi);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
      const name = `${label.tag || label.code} ${label.title}`.replace(/[^\p{L}\p{N}._-]+/gu, ' ');
      return new File([blob!], `${name.trim()}.png`, { type: 'image/png' });
    }),
  );
}

/** Am Handy das Teilen-Menü, dort lassen sich Bilder auch sichern. Am PC lädt der Browser sie herunter. */
async function handOver(files: File[]): Promise<boolean> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files })) {
    return navigator.share({ files }).then(
      () => true,
      () => false,
    );
  }
  for (const file of files) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
  return true;
}
