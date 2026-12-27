import type { companies, customers, orders } from '../../db/schema.ts';
import { formatPeriod } from '../dates.ts';
import type { Taxation } from '../taxation.ts';
import type { DocumentFacts } from './layout.ts';
import {
  type DocumentContent,
  type DocumentKind,
  fillIn,
  type Layout,
  type Placeholder,
  type TextKind,
  textsOf,
} from './model.ts';

/* Trägt zusammen, was auf einem Beleg steht, und füllt die Platzhalter in den Texten aus. */

export type CompanyFacts = Pick<
  typeof companies.$inferSelect,
  | 'name'
  | 'street'
  | 'postalCode'
  | 'city'
  | 'phone'
  | 'email'
  | 'website'
  | 'owners'
  | 'registerEntry'
  | 'taxNumber'
  | 'vatId'
  | 'bankName'
  | 'iban'
  | 'bic'
>;
export type CustomerFacts = Pick<
  typeof customers.$inferSelect,
  'name' | 'contact' | 'street' | 'postalCode' | 'city'
>;
type OrderFacts = Pick<
  typeof orders.$inferSelect,
  'number' | 'name' | 'place' | 'startsOn' | 'startsAt' | 'endsOn' | 'endsAt'
>;

export interface FactsInput {
  kind: DocumentKind;
  /** Mit Version, siehe documentTitle. */
  title: string;
  taxation: Taxation;
  layout: Layout;
  content: DocumentContent;
  /** Tag, der als Datum auf dem Beleg steht. */
  date: string;
  validUntil: string | null;
  /** Nummer des Angebots, zu dem eine Auftragsbestätigung gehört. */
  quoteNumber: string | null;
  contactName: string;
  company: CompanyFacts;
  customer: CustomerFacts | null;
  order: OrderFacts;
  logo: DocumentFacts['logo'];
}

export const documentTitle = ({ number, version }: { number: string; version: number }) =>
  version > 1 ? `${number}, Version ${version}` : number;

export const greeting = (customer: Pick<CustomerFacts, 'contact'> | null) =>
  customer?.contact ? `Guten Tag ${customer.contact},` : 'Guten Tag,';

/** Auf Belegen steht das Jahr immer dabei. */
export const fullPeriod = (from: string, to: string) => formatPeriod(from, to, '0000');
export const fullDay = (day: string) => fullPeriod(day, day);

export const cityLine = (one: { postalCode: string; city: string }) =>
  `${one.postalCode} ${one.city}`.trim();

export function factsOf(input: FactsInput): DocumentFacts {
  const { kind, content, company, customer, order } = input;
  const values: Record<Placeholder, string> = {
    anrede: greeting(customer),
    kunde: customer?.name ?? '',
    auftrag: order.name,
    zeitraum: fullPeriod(order.startsOn, order.endsOn),
    ort: order.place,
    nummer: input.title,
    gueltig_bis: input.validUntil ? fullDay(input.validUntil) : '',
    ansprechpartner: input.contactName,
    firma: company.name,
  };
  const used = textsOf(kind);
  const text = (one: TextKind) => (used.includes(one) ? fillIn(content.texts[one], values) : '');
  const present = (rows: [string, string][]) => rows.filter(([, value]) => value);
  const { parts } = input.layout;
  const isDelivery = kind === 'delivery';
  return {
    kind,
    title: input.title,
    taxation: input.taxation,
    layout: input.layout,
    content: {
      ...content,
      texts: {
        intro: text('intro'),
        closing: text('closing'),
        payment: text('payment'),
        terms: text('terms'),
      },
    },
    company: {
      name: company.name,
      address: [company.street, cityLine(company)].filter(Boolean),
      footer: footerOf(company),
    },
    recipient: customer
      ? [customer.name, customer.contact, customer.street, cityLine(customer)].filter(Boolean)
      : [],
    details: present([
      ['Datum', fullDay(input.date)],
      ['Gültig bis', values.gueltig_bis],
      ['Zum Angebot', input.quoteNumber ?? ''],
      ['Auftrag', `Nr. ${order.number}`],
      ...(parts.contact
        ? ([
            ['Ansprechpartner', input.contactName],
            ['Telefon', company.phone],
            ['E-Mail', company.email],
          ] as [string, string][])
        : []),
    ]),
    event: present([
      ['Auftrag', order.name],
      ...(isDelivery
        ? ([
            ['Übergabe', `${fullDay(order.startsOn)}, ${order.startsAt.slice(0, 5)} Uhr`],
            ['Rückgabe', `${fullDay(order.endsOn)}, ${order.endsAt.slice(0, 5)} Uhr`],
          ] as [string, string][])
        : ([['Zeitraum', values.zeitraum]] as [string, string][])),
      ['Ort', order.place],
    ]),
    customer: customer?.name ?? '',
    logo: input.logo,
  };
}

const labelled = (label: string, value: string) => (value ? `${label} ${value}` : '');

/** Vier Spalten: Anschrift, Kontakt, Pflichtangaben und Bank. Leeres fällt weg. */
export const footerOf = (company: CompanyFacts): string[][] =>
  [
    [company.name, company.street, cityLine(company)],
    [labelled('Telefon', company.phone), company.email, company.website],
    [
      company.owners,
      company.registerEntry,
      labelled('Steuernummer', company.taxNumber),
      labelled('USt-IdNr.', company.vatId),
    ],
    [
      company.bankName,
      // Geschützte Leerzeichen: Die IBAN soll nicht mittendrin umbrechen.
      labelled('IBAN', company.iban).replaceAll(' ', '\u00a0'),
      labelled('BIC', company.bic),
    ],
  ]
    .map((column) => column.filter(Boolean))
    .filter((column) => column.length > 0);
