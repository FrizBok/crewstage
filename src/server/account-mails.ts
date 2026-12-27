import { roleLabels } from '../components/roles.ts';
import type { CurrentUser } from './auth.ts';
import { passwordLinkUrl } from './base-url.ts';
import { formatDateTime, renderMail } from './mail-templates.ts';
import { company, mail } from './runtime.ts';
import { tenantOf } from './session.ts';
import type { TeamMember } from './users.ts';

/* Mails rund um den Zugang. Sie kommen immer von CrewStage, nie von der Firma. */

interface Link {
  token: string;
  expiresAt: Date;
}

export const imprint = async () => (await mail.system.settings())?.imprint || 'CrewStage';

/** Beide liefern false, solange der Versand von CrewStage nicht eingerichtet ist. */
export async function sendInvitation(
  chef: CurrentUser,
  member: TeamMember,
  { token, expiresAt }: Link,
): Promise<boolean> {
  const content = await renderMail('einladung', {
    firma_name: (await company.get(tenantOf(chef))).name,
    empfaenger_name: member.name,
    eingeladen_von: chef.name,
    rolle: roleLabels[member.role],
    link: passwordLinkUrl(token),
    gueltig_bis: formatDateTime(expiresAt),
    betreiber_angaben: await imprint(),
  });
  return mail.system.send({ to: member.email, ...content });
}

export async function sendReset(
  user: { name: string; email: string },
  { token, expiresAt }: Link,
): Promise<boolean> {
  const content = await renderMail('passwort', {
    empfaenger_name: user.name,
    link: passwordLinkUrl(token),
    gueltig_bis: formatDateTime(expiresAt),
    betreiber_angaben: await imprint(),
  });
  return mail.system.send({ to: user.email, ...content });
}
