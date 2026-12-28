'use client';

import { Check, ImageDown, Printer } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';
import { SelectField, TextField } from '../../../../components/fields.tsx';
import { markPrinted } from './actions.ts';
import type { LabelTemplate } from '../../../../server/stock/label-model.ts';
import { measures, sheet, sheetFormat } from './formats.ts';
import { dataOf, drawLabel, loadParts } from './picture.ts';
import type { Pictures } from './pictures.tsx';

export function PrintPanel({
  ids,
  templates,
  first,
  filter,
  pictures,
}: {
  /** Was nach dem Drucken als erledigt gilt. */
  ids: string[];
  templates: LabelTemplate[];
  first: number;
  /** Gewerk, auf das sich die offene Liste eingrenzen lässt. null: Es geht um etwas Bestimmtes. */
  filter: { current: string; categories: { id: string; name: string }[] } | null;
  /** null: Gedruckt wird auf einen A4-Bogen statt mit einer Vorlage. */
  pictures: Pictures | null;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [wasPrinted, setWasPrinted] = useState(false);
  const [isPending, startTransition] = useTransition();
  const show = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    startTransition(() => router.replace(`${path}?${next}`, { scroll: false }));
  };
  return (
    <>
      <div className="app-form">
        {filter && (
          <SelectField
            name="gewerk"
            label="Gewerk"
            defaultValue={filter.current}
            options={[
              { value: '', label: 'Alles, auch Cases' },
              ...filter.categories.map(({ id, name }) => ({ value: id, label: name })),
            ]}
            onChange={(event) => show('gewerk', event.target.value)}
          />
        )}
        <SelectField
          name="vorlage"
          label="Vorlage"
          defaultValue={pictures?.template.id ?? sheetFormat}
          options={[
            ...templates.map((one) => ({ value: one.id, label: `${one.name}, ${measures(one)}` })),
            { value: sheetFormat, label: sheet.name },
          ]}
          onChange={(event) => show('vorlage', event.target.value)}
        />
        {!pictures && (
          <TextField
            key={first}
            name="ab"
            label="Erstes freies Etikett auf dem Bogen"
            type="number"
            min={1}
            max={sheet.perPage}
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
        <Link
          className="cs-button cs-button--quiet"
          href={`/lager/etiketten/vorlagen${pictures ? `?vorlage=${pictures.template.id}` : ''}`}
        >
          Vorlagen bearbeiten
        </Link>
      </div>
      <p className="cs-small cs-muted">
        Stell im Druckfenster „Tatsächliche Größe“ oder 100 % ein, ohne Ränder.
        {pictures &&
          ` Druckst du über die App des Druckers, nimm „Als Bild“ und füg das Bild dort auf einem Etikett von ${measures(pictures.template)} ein.`}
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

async function filesOf({ labels, sender, template }: Pictures): Promise<File[]> {
  const logo = await loadParts(sender.logoUrl);
  return Promise.all(
    labels.map(async (label) => {
      const canvas = document.createElement('canvas');
      drawLabel(canvas, template, dataOf(label, sender), logo);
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
