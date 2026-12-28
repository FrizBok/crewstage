import { addDays, daysIn } from '../dates.ts';
import type { Taxation } from '../taxation.ts';
import { type CompanyFacts, factsOf } from './facts.ts';
import type { DocumentFacts } from './layout.ts';
import { type DocumentKind, type DocumentTemplate, type Item, startTexts } from './model.ts';

/* Ein erfundener Auftrag, an dem man beim Gestalten sieht, wie eine Vorlage aussieht. */

const item = (id: number, name: string, more: Partial<Item>): Item => ({
  id: String(id),
  source: null,
  name,
  description: '',
  quantity: 1,
  unit: 'piece',
  priceCents: 0,
  days: 3,
  factor: 2,
  usesScale: true,
  discount: 0,
  isOptional: false,
  ...more,
});
const service = { days: null, factor: 1, usesScale: false } as const;

const groups = [
  {
    id: 'ton',
    name: 'Ton',
    items: [
      item(1, 'Line-Array, 8 Elemente', {
        description: 'Mit Endstufen, Rigging und Verkabelung',
        quantity: 2,
        priceCents: 240_00,
      }),
      item(2, 'Digitalmischpult, 32 Kanäle', { priceCents: 90_00 }),
      item(3, 'Funkmikrofon', { quantity: 6, priceCents: 18_00, discount: 10 }),
    ],
  },
  {
    id: 'licht',
    name: 'Licht',
    items: [
      item(4, 'Moving Head', { quantity: 12, priceCents: 25_00 }),
      item(5, 'Nebelmaschine', { priceCents: 20_00, isOptional: true }),
    ],
  },
  {
    id: 'personal',
    name: 'Personal und Transport',
    items: [
      item(6, 'Techniker', { quantity: 24, unit: 'hour', priceCents: 45_00, ...service }),
      item(7, 'An- und Abfahrt', { quantity: 120, unit: 'kilometre', priceCents: 80, ...service }),
    ],
  },
];

export function sampleFacts({
  kind,
  template,
  company,
  taxation,
  contactName,
  today,
  logo,
}: {
  kind: DocumentKind;
  template: Pick<DocumentTemplate, 'layout' | 'texts' | 'validDays'>;
  company: CompanyFacts;
  taxation: Taxation;
  contactName: string;
  today: string;
  logo: DocumentFacts['logo'];
}): DocumentFacts {
  const startsOn = addDays(today, 30);
  const endsOn = addDays(startsOn, 2);
  return factsOf({
    kind,
    title: { quote: 'AN-0042', confirmation: 'AB-0017', delivery: 'LS-0008' }[kind],
    taxation,
    layout: template.layout,
    content: {
      groups,
      discount: 5,
      texts: startTexts(template.texts, kind),
      orderDays: daysIn(startsOn, endsOn),
    },
    date: today,
    validUntil: kind === 'quote' ? addDays(today, template.validDays) : null,
    quoteNumber: kind === 'confirmation' ? 'AN-0042' : null,
    contactName,
    company,
    customer: {
      name: 'Musterkunde GmbH',
      contact: 'Erika Beispiel',
      street: 'Beispielstraße 12',
      postalCode: '12345',
      city: 'Musterstadt',
    },
    order: {
      number: 12,
      name: 'Sommerfest',
      place: 'Stadtpark Musterstadt',
      startsOn,
      startsAt: '08:00',
      endsOn,
      endsAt: '18:00',
    },
    logo,
  });
}
