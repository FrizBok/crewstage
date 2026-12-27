'use client';

import { FileUp, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { shrink } from './shrink.ts';

const maxBytes = 5 * 1024 * 1024;

/** Ein Papier als Foto oder PDF. Fotos werden schon auf dem Gerät verkleinert. */
export function DocumentField({
  label,
  hint = 'Foto oder PDF, höchstens 5 MB.',
  error,
  onFile,
}: {
  label: string;
  hint?: string;
  error?: string;
  onFile: (file: File) => void;
}) {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  const message = problem || error;
  return (
    <div className="cs-field">
      <span className="app-photo-pick">
        <label className="cs-button cs-button--secondary">
          <FileUp className="cs-icon" aria-hidden />
          {name ? 'Andere Datei' : label}
          <input
            className="app-visually-hidden"
            type="file"
            accept="image/*,application/pdf"
            aria-describedby={message ? 'file-error' : 'file-hint'}
            onChange={async (event) => {
              const input = event.currentTarget;
              const chosen = input.files?.[0];
              if (!chosen) return;
              const isPdf = chosen.type === 'application/pdf' || /\.pdf$/i.test(chosen.name);
              const file = isPdf ? chosen : await shrink(chosen).catch(() => null);
              // Leeren, damit sich dieselbe Datei noch einmal wählen lässt.
              input.value = '';
              if (!file) setProblem('Nimm ein PDF oder ein Bild als PNG, JPG oder WebP.');
              else if (file.size > maxBytes) {
                setProblem('Die Datei ist zu groß. Nimm eine mit höchstens 5 MB.');
              } else {
                setProblem('');
                setName(chosen.name);
                onFile(file);
              }
            }}
          />
        </label>
        {name && <span className="app-changes">{name}</span>}
      </span>
      {message ? (
        <span className="cs-field__error" id="file-error" role="alert">
          <TriangleAlert className="cs-icon" aria-hidden />
          {message}
        </span>
      ) : (
        <span className="cs-field__hint" id="file-hint">
          {hint}
        </span>
      )}
    </div>
  );
}
