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
  angebot: CustomerValues & Amount & { angebot_gueltig_bis: string; zeitraum: string };
  auftragsbestaetigung: CustomerValues & Amount & { zeitraum: string };
  lieferschein: CustomerValues & { uebergabe: string; rueckgabe: string };
}

/** Mails einer Firma an ihre Kunden. Leere Angaben lassen ihren Abschnitt weg. */
interface CustomerValues {
  auftrag_name: string;
  anrede: string;
  beleg_nummer: string;
  ort: string;
  absender_name: string;
  firma_name: string;
  /** #rrggbb, steht ohne Anführungszeichen im Stil. */
  firma_farbe: string;
  /** Mit Zeilenumbrüchen, im HTML werden daraus Zeilen. */
  firma_angaben: string;
  firma_angaben_text: string;
  /** Bild mit der Kennung firma-logo im Anhang, oder leer. */
  firma_logo: string;
  firma_logo_breite: string;
  firma_logo_hoehe: string;
  ueber_crewstage: string;
  firma_antwort_adresse: string;
}
interface Amount {
  /** „Gesamtbetrag inkl. MwSt.“, bei Kleinunternehmern nur „Gesamtbetrag“. */
  betrag_bezeichnung: string;
  gesamtbetrag: string;
}

export type CustomerMail = 'angebot' | 'auftragsbestaetigung' | 'lieferschein';
const customerMails: string[] = ['angebot', 'auftragsbestaetigung', 'lieferschein'];

const directory = path.join(process.cwd(), 'emails');
const read = (file: string) => readFile(path.join(directory, file), 'utf8');

export async function renderMail<Name extends keyof Templates>(
  name: Name,
  values: Templates[Name],
): Promise<MailContent> {
  const [html, text, subjects] = await Promise.all([
    read(`${name}.html`),
    read(`${name}.txt`),
    read('betreff.json'),
  ]);
  const subjectTemplate = (JSON.parse(subjects) as Record<Name, string>)[name];
  // Zeilenumbrüche könnten zusätzliche Kopfzeilen in die Mail schmuggeln.
  const subject = fill(subjectTemplate, values, (value) => value.replace(/\s+/g, ' '));
  return {
    subject,
    text: fill(text, values, (value) => value),
    html: fill(html, { ...values, betreff: subject }, (value) =>
      escapeHtml(value).replaceAll('\n', '<br>'),
    ),
    // Kunden sehen das Logo der Firma, nicht das von CrewStage.
    attachments: customerMails.includes(name)
      ? []
      : [
          {
            filename: 'crewstage-logo.png',
            content: await readFile(path.join(directory, 'crewstage-logo.png')),
            cid: 'crewstage-logo',
          },
        ],
  };
}

function fill(template: string, values: object, encode: (value: string) => string): string {
  const valueOf = (name: string) => {
    const value = (values as Record<string, unknown>)[name];
    if (typeof value !== 'string') throw new Error(`E-Mail-Vorlage: Wert für ${name} fehlt`);
    return value;
  };
  return (
    template
      // Abschnitte: # nur mit Wert, ^ nur ohne. Steht die Marke allein in einer Zeile, fällt die Zeile weg.
      .replace(
        /{{([#^])(\w+)}}\n?([^]*?){{\/\2}}(?:\n|$)?/g,
        (_, sign: string, name: string, inner: string) =>
          (sign === '#') === (valueOf(name) !== '') ? inner : '',
      )
      .replace(/{{(\w+)}}/g, (_, name: string) => encode(valueOf(name)))
  );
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
