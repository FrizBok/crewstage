'use client';

import { Download } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect } from 'react';
import { TextField } from '../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../components/form.tsx';
import { createBackup } from './actions.ts';

/** isNext: Es liegt schon eine bereit, dann ist das Herunterladen wichtiger. */
export function CreateForm({ isNext }: { isNext: boolean }) {
  const [state, action] = useActionState(createBackup, {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField
        name="password"
        label="Passwort für diese Sicherung"
        type="password"
        autoComplete="new-password"
        hint="Leg es in deinen Passwortmanager. Ohne dieses Passwort öffnet niemand die Sicherung, auch du nicht."
        state={state}
      />
      <TextField
        name="repeat"
        label="Passwort wiederholen"
        type="password"
        autoComplete="new-password"
        state={state}
      />
      <div className="app-actions">
        <SubmitButton variant={isNext ? 'secondary' : 'primary'}>Sicherung erstellen</SubmitButton>
      </div>
    </form>
  );
}

/** Fragt nach, bis die Sicherung fertig ist. */
export function Waiting() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 2_000);
    return () => clearInterval(timer);
  }, [router]);
  return (
    <p className="app-text" role="status">
      Die Sicherung wird erstellt. Das kann einige Minuten dauern, du kannst die Seite so lange
      verlassen.
    </p>
  );
}

export function DownloadLink({ size }: { size: string }) {
  const router = useRouter();
  return (
    <a
      className="cs-button cs-button--primary"
      href="/api/sicherung"
      download
      // Danach steht der Abruf in der Liste.
      onClick={() => setTimeout(() => router.refresh(), 3_000)}
    >
      <Download className="cs-icon" aria-hidden />
      Herunterladen ({size})
    </a>
  );
}
