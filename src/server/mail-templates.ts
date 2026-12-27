import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { timeZone } from './audit.ts';
import type { MailContent } from './smtp.ts';

/** Vorlagen aus dem Ordner emails und die Werte, die sie brauchen. */
interface Templates {
  einladung: {
    firma_name: string;
    empfaenger_name: string;
    eingeladen_von: string;
    rolle: string;
    link: string;
    gueltig_bis: string;
    betreiber_angaben: string;
  };
  firma: {
    firma_name: string;
    empfaenger_name: string;
    eingeladen_von: string;
    link: string;
    gueltig_bis: string;
    betreiber_angaben: string;
  };
  passwort: {
    empfaenger_name: string;
    link: string;
    gueltig_bis: string;
    betreiber_angaben: string;
  };
  'test-mail': {
    ausgeloest_von: string;
    absender_adresse: string;
    smtp_server: string;
    gesendet_am: string;
    betreiber_angaben: string;
  };
}

const directory = path.join(process.cwd(), 'emails');
const read = (file: string) => readFile(path.join(directory, file), 'utf8');

export async function renderMail<Name extends keyof Templates>(
  name: Name,
  values: Templates[Name],
): Promise<MailContent> {
  const [html, text, subjects, logo] = await Promise.all([
    read(`${name}.html`),
    read(`${name}.txt`),
    read('betreff.json'),
    readFile(path.join(directory, 'crewstage-logo.png')),
  ]);
  const subjectTemplate = (JSON.parse(subjects) as Record<Name, string>)[name];
  // Zeilenumbrüche könnten zusätzliche Kopfzeilen in die Mail schmuggeln.
  const subject = fill(subjectTemplate, values, (value) => value.replace(/\s+/g, ' '));
  return {
    subject,
    text: fill(text, values, (value) => value),
    html: fill(html, { ...values, betreff: subject }, escapeHtml),
    attachments: [{ filename: 'crewstage-logo.png', content: logo, cid: 'crewstage-logo' }],
  };
}

function fill(template: string, values: object, encode: (value: string) => string): string {
  return template.replace(/{{(.*?)}}/g, (_, name: string) => {
    const value = (values as Record<string, unknown>)[name];
    if (typeof value !== 'string') throw new Error(`E-Mail-Vorlage: Wert für ${name} fehlt`);
    return encode(value);
  });
}

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => entities[char]!);

const dateAndTime = new Intl.DateTimeFormat('de-DE', {
  timeZone,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** Zum Beispiel "3. Januar 2027 um 17:30 Uhr". */
export const formatDateTime = (date: Date) => `${dateAndTime.format(date)} Uhr`;
