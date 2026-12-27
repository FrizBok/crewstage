'use client';

import { Printer } from 'lucide-react';

export function PrintButton() {
  return (
    <button
      type="button"
      className="cs-button cs-button--secondary app-desktop app-noprint"
      onClick={() => print()}
    >
      <Printer className="cs-icon" aria-hidden />
      Drucken
    </button>
  );
}
