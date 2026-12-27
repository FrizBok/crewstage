import { roleLabels } from '../components/roles.ts';
import type { CurrentUser } from './auth.ts';
import { passwordLinkUrl } from './base-url.ts';
import type { FormState } from './form.ts';
import { formatDateTime, renderMail } from './mail-templates.ts';
import { MailError } from './smtp.ts';
import { company, mail } from './runtime.ts';
import { tenantOf } from './session.ts';
import type { TeamMember } from './users.ts';

/* Mails rund um den Zugang. Sie kommen immer von CrewStage, nie von der Firma. */

interface Link {
  token: string;
  expiresAt: Date;
}

export const imprint = async () => (await mail.system.settings())?.imprint || 'CrewStage';

export interface LinkState extends FormState {
  link?: {
    token: string;
    validUntil: string;
    name: string;
    delivery: 'mail' | 'manual' | 'failed';
  };
}

/** Verschickt einen Link und macht daraus die Anzeige. Weitergeben lässt er sich so immer auch selbst. */
export async function share(
  name: string,
  { token, expiresAt }: Link,
  send: () => Promise<boolean>,
): Promise<LinkState['link']> {
  const shown = { token, validUntil: formatDateTime(expiresAt), name };
  try {
    return { ...shown, delivery: (await send()) ? 'mail' : 'manual' };
  } catch (error) {
    if (!(error instanceof MailError)) throw error;
    console.error('Link nicht verschickt:', error.message);
    return { ...shown, delivery: 'failed' };
  }
}

/** Die Mails hier liefern false, solange der Versand von CrewStage nicht eingerichtet ist. */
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

/** Für den ersten Chef einer neuen Firma. */
export async function sendCompanyInvitation(
  operator: CurrentUser,
  company: Link & { name: string; chef: { name: string; email: string } },
): Promise<boolean> {
  const content = await renderMail('firma', {
    firma_name: company.name,
    empfaenger_name: company.chef.name,
    eingeladen_von: operator.name,
    link: passwordLinkUrl(company.token),
    gueltig_bis: formatDateTime(company.expiresAt),
    betreiber_angaben: await imprint(),
  });
  return mail.system.send({ to: company.chef.email, ...content });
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
