import type { Metadata } from 'next';
import Link from 'next/link';
import { auth } from '../../../../server/runtime.ts';
import { PasswordForm } from './form.tsx';

// Die Adresse enthält das Geheimnis, sie soll nirgends als Herkunft auftauchen.
export const metadata: Metadata = { title: 'Passwort festlegen', referrer: 'no-referrer' };

export default async function PasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await auth.findPasswordLink(token);
  if (!link) {
    return (
      <>
        <h1 className="cs-title-1">Der Link gilt nicht mehr</h1>
        <p className="cs-muted">
          Er ist abgelaufen oder wurde schon benutzt. Lass dir von deinem Chef einen neuen geben.
        </p>
        <Link className="cs-button cs-button--secondary" href="/anmelden">
          Zur Anmeldung
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className="cs-title-1">{link.isInvitation ? `Hallo ${link.name}` : 'Neues Passwort'}</h1>
      <p className="cs-muted">
        {link.isInvitation
          ? link.company
            ? `${link.company} plant mit CrewStage. Leg dein Passwort fest, dann bist du drin.`
            : 'Du betreibst dieses CrewStage. Leg dein Passwort fest, dann kannst du Firmen anlegen.'
          : 'Danach bist du hier angemeldet und auf allen anderen Geräten abgemeldet.'}
      </p>
      <PasswordForm token={token} email={link.email} isInvitation={link.isInvitation} />
    </>
  );
}
