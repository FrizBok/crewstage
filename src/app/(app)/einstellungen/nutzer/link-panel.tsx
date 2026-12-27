'use client';

import { Check, Copy, Mail, TriangleAlert } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import type { LinkState } from './actions.ts';

const never = () => () => {};

/** Zeigt den Link einmalig an. Gespeichert ist nur sein Hash, später lässt er sich nicht mehr abrufen. */
export function LinkPanel({ link }: { link: NonNullable<LinkState['link']> }) {
  const [copied, setCopied] = useState(false);
  const origin = useSyncExternalStore(
    never,
    () => location.origin,
    () => '',
  );
  const url = `${origin}/passwort/${link.token}`;
  const texts = {
    mail: `Die E-Mail an ${link.name} ist raus. Falls sie nicht ankommt, gib diesen Link weiter.`,
    manual: `Gib ${link.name} diesen Link, zum Beispiel per Messenger.`,
    failed: `Die E-Mail an ${link.name} ließ sich nicht verschicken. Gib den Link selbst weiter.`,
  };
  return (
    <div
      className={`cs-notice ${link.delivery === 'failed' ? 'cs-notice--warning' : ''}`}
      role="status"
    >
      {link.delivery === 'failed' ? (
        <TriangleAlert className="cs-icon" aria-hidden />
      ) : (
        <Mail className="cs-icon" aria-hidden />
      )}
      <div className="cs-notice__text">
        <p className="cs-strong">{texts[link.delivery]}</p>
        <p className="cs-small app-link-box">{url}</p>
        <p className="cs-small cs-muted">
          Gilt {link.days === 1 ? '24 Stunden' : `${link.days} Tage`} und nur einmal.
        </p>
      </div>
      <button
        type="button"
        className="cs-button cs-button--secondary"
        onClick={async () => {
          // Ohne HTTPS gibt es keine Zwischenablage; dann bleibt der Link zum Markieren stehen.
          await navigator.clipboard?.writeText(url).then(
            () => setCopied(true),
            () => {},
          );
        }}
      >
        {copied ? (
          <Check className="cs-icon" aria-hidden />
        ) : (
          <Copy className="cs-icon" aria-hidden />
        )}
        {copied ? 'Link kopiert' : 'Link kopieren'}
      </button>
    </div>
  );
}
