import type { Metadata } from 'next';
import { TestMail } from '../../../../components/test-mail.tsx';
import { company, mail } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { sendTest } from './actions.ts';
import { SenderChoice } from './sender-choice.tsx';

export const metadata: Metadata = { title: 'E-Mail' };

export default async function MailPage() {
  const chef = await requirePermission('mail:manage');
  const [{ sender, own }, { name, email }] = await Promise.all([
    mail.company.settings(tenantOf(chef)),
    company.get(tenantOf(chef)),
  ]);
  return (
    <div className="app-columns">
      <section className="app-section">
        <h2 className="cs-title-2">Absender für Mails an eure Kunden</h2>
        <p className="app-text cs-muted">
          Gilt für alles, was ihr aus CrewStage verschickt, später zum Beispiel Angebote.
          Einladungen und Passwort-Mails kommen immer von CrewStage.
        </p>
        <SenderChoice key={sender} sender={sender} own={own} company={{ name, email }} />
      </section>
      <TestMail key={`test-${sender}`} to={chef.email} send={sendTest} />
    </div>
  );
}
