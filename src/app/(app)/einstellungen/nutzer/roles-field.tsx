'use client';

import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { roleOptions } from '../../../../components/roles.ts';
import type { Role } from '../../../../server/permissions.ts';

/** Eine Person kann mehrere Rollen haben, zum Beispiel Lager und Techniker. */
export function RolesField({
  initial,
  isSelf = false,
  error,
}: {
  initial: Role[];
  isSelf?: boolean;
  error?: string;
}) {
  const [roles, setRoles] = useState(initial);
  return (
    <div className="cs-field">
      <fieldset
        className="app-choice app-choice--pairs"
        disabled={isSelf}
        aria-describedby={error ? 'roles-error' : 'roles-hint'}
      >
        <legend className="cs-field__label">Rollen</legend>
        {roleOptions.map(({ value, label }) => (
          <label key={value}>
            <input
              type="checkbox"
              name="roles"
              value={value}
              // Mit „checked“ spränge die Auswahl zurück, wenn React das Formular nach dem Absenden leert.
              defaultChecked={roles.includes(value)}
              onChange={(event) =>
                setRoles(
                  event.target.checked ? [...roles, value] : roles.filter((role) => role !== value),
                )
              }
            />
            <span className="cs-strong">{label}</span>
          </label>
        ))}
      </fieldset>
      {error ? (
        <span className="cs-field__error" id="roles-error">
          <TriangleAlert className="cs-icon" aria-hidden />
          {error}
        </span>
      ) : (
        <span className="cs-field__hint" id="roles-hint">
          {isSelf
            ? 'Deine eigenen Rollen kann nur ein anderer Chef ändern.'
            : 'Mehrere sind möglich. Es gelten die Rechte aller gewählten Rollen zusammen.'}
        </span>
      )}
    </div>
  );
}
