import type { Metadata } from 'next';
import { SmtpForm } from '../../../components/smtp-form.tsx';
import { TestMail } from '../../../components/test-mail.tsx';
import { mail } from '../../../server/runtime.ts';
import { requireOperator } from '../../../server/session.ts';
import { saveSystemMail, sendSystemTest } from './actions.ts';

export const metadata: Metadata = { title: 'Versand' };

export default async function SystemMailPage() {
  const operator = await requireOperator();
  const access = await mail.system.settings();
  return (
    <>
      <h1 className="cs-title-1">Versand</h1>
      <div className="app-columns">
        <section className="app-section">
          <p className="app-text cs-muted">
            Über dieses Postfach gehen alle Einladungen und Passwort-Mails, und die Mails der
            Firmen, die kein eigenes Postfach eingetragen haben.
          </p>
          <SmtpForm
            access={access}
            imprint={access?.imprint ?? ''}
            save={saveSystemMail}
            fromNameHint="Steht im Postfach der Empfänger, zum Beispiel CrewStage."
          />
        </section>
        {access && <TestMail to={operator.email} send={sendSystemTest} />}
      </div>
    </>
  );
}
