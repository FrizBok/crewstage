import type { Metadata } from 'next';
import { SmtpForm } from '../../../../components/smtp-form.tsx';
import { TestMail } from '../../../../components/test-mail.tsx';
import { mail } from '../../../../server/runtime.ts';
import { requireOperator } from '../../../../server/session.ts';
import { saveSystemMail, sendSystemTest } from './actions.ts';

export const metadata: Metadata = { title: 'CrewStage-Versand' };

export default async function SystemMailPage() {
  const operator = await requireOperator();
  const access = await mail.system.settings();
  return (
    <>
      <section className="app-section">
        <h2 className="cs-title-2">CrewStage-Versand</h2>
        <p className="app-text cs-muted">
          Über dieses Postfach gehen alle Einladungen und Passwort-Mails, und die Mails der Firmen,
          die kein eigenes Postfach eingetragen haben. Nur du als Betreiber von CrewStage siehst
          diese Seite.
        </p>
        <SmtpForm
          access={access}
          imprint={access?.imprint ?? ''}
          save={saveSystemMail}
          fromNameHint="Steht im Postfach der Empfänger, zum Beispiel CrewStage."
        />
      </section>
      {access && <TestMail to={operator.email} send={sendSystemTest} />}
    </>
  );
}
