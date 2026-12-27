import { formatTime } from '../dates.ts';
import { emailAddress, InputError, requiredText } from '../input.ts';
import type { MailService } from '../mail.ts';
import { type CustomerMail, renderMail } from '../mail-templates.ts';
import { MailError } from '../smtp.ts';
import type { createCompanyService } from '../company.ts';
import type { createOrderService } from '../orders/orders.ts';
import { formatEuro } from '../stock/amounts.ts';
import { type Actor, gone, tenantOf } from '../stock/shared.ts';
import { readable } from './colors.ts';
import type { DocumentService } from './documents.ts';
import { footerOf, fullDay, fullPeriod } from './facts.ts';
import { type LoadLogo, mailLogo } from './logo.ts';
import type { DocumentKind } from './model.ts';
import { templateFor } from './templates.ts';

interface Options {
  documents: DocumentService;
  orders: ReturnType<typeof createOrderService>;
  company: ReturnType<typeof createCompanyService>;
  mail: MailService;
  loadLogo: LoadLogo;
}

const mails: Record<DocumentKind, CustomerMail> = {
  quote: 'angebot',
  confirmation: 'auftragsbestaetigung',
  delivery: 'lieferschein',
};

/** Schickt fertige Belege an Kunden, über CrewStage oder das eigene Postfach der Firma. */
export function createDocumentMailService({
  documents,
  orders,
  company: companies,
  mail,
  loadLogo,
}: Options) {
  /** Klappt es nicht, bleibt der Beleg, wie er ist, und lässt sich noch einmal senden. */
  async function send(
    actor: Actor,
    id: string,
    input: { to: unknown; greeting: unknown },
  ): Promise<string> {
    const to = emailAddress('to', input.to);
    const anrede = requiredText('greeting', input.greeting, 'Trag eine Anrede ein.');
    const document = await documents.get(actor, id);
    const pdf = document && (await documents.file(actor, id, 'pdf'));
    if (!pdf || document.status === 'replaced') throw gone();

    const tenant = tenantOf(actor);
    const company = await companies.get(tenant);
    const isOverCrewStage = company.mailSender === 'crewstage';
    if (isOverCrewStage && !company.email) {
      throw new InputError(
        'form',
        'Trag in den Firmendaten eine E-Mail-Adresse ein. Dorthin gehen die Antworten der Kunden.',
      );
    }
    const order = (await orders.get(actor, document.order.id))!;
    const found = await loadLogo(tenant);
    const logo = found && (await mailLogo(found));
    const { accent } = templateFor(document.templates, document.templateId).layout;
    const details = footerOf(company)
      .slice(0, 3)
      .map((column) => column.join(' · '))
      .join('\n');
    const values = {
      auftrag_name: order.name,
      anrede,
      beleg_nummer: document.title,
      ort: order.place,
      absender_name: document.contactName,
      firma_name: company.name,
      firma_farbe: readable(accent, '#0a0f1d'),
      firma_angaben: details,
      firma_angaben_text: details,
      firma_logo: logo ? 'ja' : '',
      firma_logo_breite: String(logo?.width ?? ''),
      firma_logo_hoehe: String(logo?.height ?? ''),
      ueber_crewstage: isOverCrewStage ? 'ja' : '',
      firma_antwort_adresse: company.email,
      zeitraum: fullPeriod(order.startsOn, order.endsOn),
      uebergabe: `${fullDay(order.startsOn)}, ${formatTime(order.startsAt)}`,
      rueckgabe: `${fullDay(order.endsOn)}, ${formatTime(order.endsAt)}`,
      angebot_gueltig_bis: document.validUntil ? fullDay(document.validUntil) : '',
      betrag_bezeichnung:
        document.taxation === 'standard' ? 'Gesamtbetrag inkl. MwSt.' : 'Gesamtbetrag',
      gesamtbetrag: document.totals ? formatEuro(document.totals.totalCents) : '',
    };
    const content = await renderMail(mails[document.kind], values);
    const attachments = [
      { filename: pdf.name, content: pdf.content, contentType: 'application/pdf' },
      ...(logo ? [{ filename: 'logo.png', content: logo.content, cid: 'firma-logo' }] : []),
    ];
    const isSent = await mail.company
      .send(tenant, { ...content, to, attachments })
      .catch((error: unknown) => {
        throw error instanceof MailError ? new InputError('form', error.message) : error;
      });
    if (!isSent) {
      throw new InputError(
        'form',
        'Der E-Mail-Versand von CrewStage ist noch nicht eingerichtet. Lad das PDF herunter und schick es selbst.',
      );
    }
    await documents.markSent(actor, id, to);
    return to;
  }

  return { send };
}
