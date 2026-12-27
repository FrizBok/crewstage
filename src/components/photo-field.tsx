'use client';

import { Camera, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { shrink } from './shrink.ts';

/**
 * Foto aufnehmen oder auswählen. Das Bild wird schon auf dem Gerät verkleinert: Ein Handyfoto hat oft
 * über 5 MB und wäre in der Halle lange unterwegs. Dabei fallen auch die Ortsangaben im Bild weg.
 */
export function PhotoField({
  label,
  error,
  onPhoto,
}: {
  label: string;
  error?: string;
  onPhoto: (photo: File) => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const message = unreadable ? 'Nimm ein Bild als PNG, JPG oder WebP.' : error;
  return (
    <div className="cs-field">
      <span className="app-photo-pick">
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element -- liegt nur auf dem Gerät
          <img src={preview} alt="Gewähltes Foto" />
        )}
        <label className="cs-button cs-button--secondary">
          <Camera className="cs-icon" aria-hidden />
          {preview ? 'Anderes Foto' : label}
          <input
            className="app-visually-hidden"
            type="file"
            accept="image/*"
            aria-describedby={message ? 'photo-error' : undefined}
            onChange={async (event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              if (!file) return;
              const photo = await shrink(file).catch(() => null);
              // Leeren, damit sich dasselbe Bild noch einmal wählen lässt.
              input.value = '';
              setUnreadable(!photo);
              if (!photo) return;
              setPreview(URL.createObjectURL(photo));
              onPhoto(photo);
            }}
          />
        </label>
      </span>
      {message && (
        <span className="cs-field__error" id="photo-error" role="alert">
          <TriangleAlert className="cs-icon" aria-hidden />
          {message}
        </span>
      )}
    </div>
  );
}
