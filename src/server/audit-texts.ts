import type { Pricing } from './stock/pricing.ts';
import { roleLabels, roleNames } from '../components/roles.ts';
import type { AuditEntry } from './audit.ts';
import { formatTime } from './dates.ts';
import { type DeadlineKind, deadlineLabel } from './deadlines/kinds.ts';
import { type DocumentKind, type DocumentStatus, kindLabels, units } from './documents/model.ts';
import type { EntryKind } from './fleet/entries.ts';
import type { VehicleKind, VehicleOwnership } from './fleet/vehicles.ts';
import type { Role } from './permissions.ts';
import type { AbsenceKind, AbsenceStatus } from './staff/absences.ts';
import type { Employment, RateUnit } from './staff/people.ts';
import type { RepairEntryKind } from './workshop/entries.ts';
import type { RepairStatus } from './workshop/repairs.ts';
import { formatEuro } from './stock/amounts.ts';
import { type Taxation, taxationLabels } from './taxation.ts';

/* Übersetzt Protokolleinträge in Sätze. Neue Tabellen und Spalten hier ergänzen. */

const things: Record<string, string> = {
  companies: 'die Firmendaten',
  files: 'eine Datei',
  mail_settings: 'das eigene Postfach',
  price_scales: 'die Mietstaffel',
  number_ranges: 'die Belegnummern',
};

/** Tabellen, deren Einträge einen Namen haben. */
const named: Record<string, string> = {
  users: 'den Nutzer',
  categories: 'das Gewerk',
  locations: 'den Lagerort',
  articles: 'das Material',
  devices: 'das Gerät',
  cases: 'das Case',
  case_items: 'den Case-Inhalt',
  customers: 'den Kunden',
  orders: 'den Auftrag',
  bookings: 'die Buchung',
  issued_items: 'die Ausgabe',
  label_templates: 'die Etiketten-Vorlage',
  label_sizes: 'die Etikettengröße',
  vehicles: 'das Fahrzeug',
  vehicle_entries: 'den Kilometer- oder Kosteneintrag für',
  deadlines: 'die Frist',
  deadline_checks: 'den Nachweis',
  repairs: 'den Werkstattauftrag',
  repair_entries: 'Zeit oder Kosten für den Werkstattauftrag',
  employees: 'die Personalangaben von',
  qualifications: 'die Qualifikation',
  absences: 'die Abwesenheit von',
  time_entries: 'den Stundeneintrag von',
  services: 'die Leistung',
  document_templates: 'die Belegvorlage',
  documents: 'den Beleg',
};

const verbs = { insert: 'angelegt', update: 'geändert', delete: 'gelöscht' };

const columns: Record<string, string> = {
  name: 'Name',
  email: 'E-Mail',
  role: 'Rolle',
  roles: 'Rollen',
  active: 'Zugang',
  street: 'Straße',
  postal_code: 'PLZ',
  city: 'Ort',
  logo_file_id: 'Logo',
  mail_sender: 'Absender',
  host: 'Mailserver',
  port: 'Port',
  security: 'Verschlüsselung',
  username: 'Benutzername',
  password_encrypted: 'Passwort',
  from_name: 'Absendername',
  from_address: 'Absenderadresse',
  description: 'Beschreibung',
  note: 'Notiz',
  category_id: 'Gewerk',
  location_id: 'Lagerort',
  parent_id: 'Liegt in',
  case_id: 'Case',
  quantity: 'Stückzahl',
  min_stock: 'Mindestbestand',
  counted_only: 'Beim Verleih nur zählen',
  missing: 'Vermisst',
  daily_price_cents: 'Miete pro Tag',
  pricing: 'Mehrere Tage',
  photo_file_id: 'Foto',
  tag: 'Geräte-ID',
  short_code: 'Kürzel',
  tag_pattern: 'Aufbau der Geräte-IDs',
  number_digits: 'Stellen der Nummer',
  taxation: 'Besteuerung',
  serial_number: 'Seriennummer',
  condition: 'Zustand',
  purchased_on: 'Kaufdatum',
  purchase_value_cents: 'Anschaffungswert',
  label_printed: 'Etikett',
  factors: 'Faktoren',
  extra_day_factor: 'Jeder weitere Tag',
  contact: 'Ansprechpartner',
  phone: 'Telefon',
  kind: 'Art',
  status: 'Stand',
  customer_id: 'Kunde',
  place: 'Ort',
  starts_on: 'Beginnt am',
  starts_at: 'Beginnt um',
  ends_on: 'Endet am',
  ends_at: 'Endet um',
  returned: 'Zurück',
  lost: 'Verloren',
  in_case_id: 'Im Case',
  width: 'Breite',
  height: 'Höhe',
  margin: 'Rand',
  dpi: 'Auflösung',
  blocks: 'Bausteine',
  license_plate: 'Kennzeichen',
  ownership: 'Gehört',
  payload_kg: 'Nutzlast',
  load_length_cm: 'Ladelänge',
  load_width_cm: 'Ladebreite',
  load_height_cm: 'Ladehöhe',
  license_class: 'Führerschein',
  registration_file_id: 'Fahrzeugschein',
  driver_id: 'Fahrer',
  title: 'Bezeichnung',
  due_on: 'Fällig am',
  interval_months: 'Wiederholung',
  remind_days: 'Erinnerung',
  closed_on: 'Abgeschlossen am',
  blocks_use: 'Einsatz',
  workshop: 'Werkstatt',
  job: 'Aufgabe',
  employment: 'Beschäftigung',
  emergency_contact: 'Notfallkontakt',
  started_on: 'Dabei seit',
  ended_on: 'Dabei bis',
  license_classes: 'Führerschein',
  rate_cents: 'Interner Satz',
  rate_unit: 'Satz gilt je',
  decided_by: 'Entschieden von',
  answer: 'Antwort',
  started_at: 'Beginn',
  ended_at: 'Ende',
  break_minutes: 'Pause',
  paused_at: 'Pause seit',
  order_id: 'Auftrag',
  repair_id: 'Werkstattauftrag',
  approved_at: 'Freigegeben am',
  approved_by: 'Freigegeben von',
  website: 'Webseite',
  owners: 'Inhaber oder Geschäftsführung',
  register_entry: 'Registereintrag',
  tax_number: 'Steuernummer',
  vat_id: 'Umsatzsteuer-ID',
  bank_name: 'Bank',
  iban: 'IBAN',
  bic: 'BIC',
  unit: 'Einheit',
  price_cents: 'Preis',
  layout: 'Aussehen',
  texts: 'Texte',
  valid_days: 'Gültigkeit',
  pattern: 'Muster',
  start_number: 'Nächste Nummer',
  start_year: 'Jahr',
  content: 'Inhalt',
  valid_until: 'Gültig bis',
  template_id: 'Vorlage',
  quote_id: 'Angebot',
  issued_on: 'Fertiggestellt am',
  sent_at: 'Gesendet am',
  sent_to: 'Gesendet an',
  decided_on: 'Entschieden am',
  pdf_file_id: 'PDF',
};

/** Auch von der Oberfläche benutzt: So heißen Art und Stand eines Auftrags überall. */
export const orderKindLabels = { event: 'Veranstaltung', rental: 'Verleih' };
export const orderStatusLabels = {
  tentative: 'Vorgemerkt',
  confirmed: 'Fest gebucht',
  cancelled: 'Abgesagt',
};

export const vehicleKindLabels: Record<VehicleKind, string> = {
  car: 'Pkw',
  van: 'Transporter',
  truck: 'Lkw',
  trailer: 'Anhänger',
  other: 'Sonstiges',
};
export const ownershipLabels: Record<VehicleOwnership, string> = {
  own: 'Eigenes Fahrzeug',
  leased: 'Geleast',
  rented: 'Gemietet',
};
export const entryKindLabels: Record<EntryKind, string> = {
  odometer: 'Kilometerstand',
  fuel: 'Tanken',
  repair: 'Reparatur und Wartung',
  insurance: 'Versicherung',
  tax: 'Steuer',
  toll: 'Maut und Parken',
  leasing: 'Leasing und Miete',
  other: 'Sonstiges',
};

/** So heißt der Stand eines Werkstattauftrags überall. */
export const repairStatusLabels: Record<RepairStatus, string> = {
  reported: 'Gemeldet',
  in_progress: 'In Arbeit',
  waiting: 'Wartet auf Teile',
  done: 'Erledigt',
  released: 'Freigegeben',
  scrapped: 'Ausgemustert',
};
export const repairEntryKindLabels: Record<RepairEntryKind, string> = {
  labor: 'Arbeitszeit',
  part: 'Ersatzteil',
  service: 'Fremde Werkstatt',
  other: 'Sonstige Kosten',
};

export const employmentLabels: Record<Employment, string> = {
  employee: 'Angestellt',
  temporary: 'Aushilfe',
  freelance: 'Freie Mitarbeit',
};
export const rateUnitLabels: Record<RateUnit, string> = { hour: 'Stunde', day: 'Tag' };
export const absenceKindLabels: Record<AbsenceKind, string> = {
  vacation: 'Urlaub',
  sick: 'Krank',
  other: 'Anderes',
};
export const absenceStatusLabels: Record<AbsenceStatus, string> = {
  requested: 'Beantragt',
  approved: 'Genehmigt',
  rejected: 'Abgelehnt',
};

/** So heißt der Stand eines Belegs überall. */
export const documentStatusLabels: Record<DocumentStatus, string> = {
  draft: 'Entwurf',
  issued: 'Fertig',
  accepted: 'Angenommen',
  declined: 'Abgelehnt',
  replaced: 'Ersetzt',
};

export const intervalText = (months: number | null) =>
  months === null
    ? 'Einmalig'
    : months === 1
      ? 'Jeden Monat'
      : months % 12 === 0
        ? months === 12
          ? 'Jedes Jahr'
          : `Alle ${months / 12} Jahre`
        : `Alle ${months} Monate`;

export function auditTitle(entry: AuditEntry): string {
  const actor = entry.actor ?? 'Der Betreiber von CrewStage';
  return `${actor} hat ${thingOf(entry)} ${verbs[entry.action]}`;
}

function thingOf({ table, subject, oldValues, newValues }: AuditEntry): string {
  const kind = named[table];
  if (!kind) return things[table] ?? `einen Eintrag in ${table}`;
  if (subject) return `${kind} ${subject}`;
  // Gelöschtes hat keinen Namen mehr, aber die letzten Werte.
  const last = { ...oldValues, ...newValues };
  if (table === 'devices') {
    return `${kind} ${last.article_id}, ${last.tag || `Nr. ${last.inventory_number}`}`;
  }
  if (table === 'case_items') return `${kind} ${last.article_id} in ${last.case_id}`;
  if (table === 'vehicle_entries') return `${kind} ${last.vehicle_id}`;
  if (table === 'deadlines') {
    const target = last.vehicle_id ?? last.device_id ?? last.article_id ?? last.user_id;
    return `${kind} ${deadlineLabel({ kind: last.kind as DeadlineKind, title: String(last.title) })}, ${target}`;
  }
  if (table === 'repairs') {
    return `${kind} ${last.title}, ${last.vehicle_id ?? last.device_id ?? last.article_id}`;
  }
  if (table === 'repair_entries') return `${kind} ${last.repair_id}`;
  if (table === 'deadline_checks') return `${kind} ${last.deadline_id}`;
  if (table === 'bookings' || table === 'issued_items') {
    const item =
      last.article_id && last.device_id
        ? last.device_id
        : (last.article_id ?? last.case_id ?? last.vehicle_id ?? last.user_id);
    return `${kind} ${item} ${table === 'bookings' ? 'für' : 'auf'} ${last.order_id}`;
  }
  if (table === 'qualifications') return `${kind} ${last.name}, ${last.user_id}`;
  if (['employees', 'absences', 'time_entries'].includes(table)) return `${kind} ${last.user_id}`;
  if (table === 'documents') {
    return `${kind} ${kindLabels[last.kind as DocumentKind]} ${last.number}`;
  }
  return `${kind} ${last.name}`;
}

const activeLabels: Record<string, string> = { articles: 'Material', cases: 'Case' };

/** Eine Zeile je geänderter Angabe. Beim Anlegen und Löschen genügt der Titel. */
export function auditChanges(entry: AuditEntry): string[] {
  if (entry.action !== 'update') return [];
  // Zählt nur mit, damit zwei Leute sich nicht überschreiben. Die Seiten stecken schon im PDF.
  const silent = ['revision', 'pages_file_id'];
  const changed = Object.keys(entry.newValues).filter((column) => !silent.includes(column));
  return changed.map((column) => {
    const label = (column === 'active' && activeLabels[entry.table]) || (columns[column] ?? column);
    // Hier stehen nur Kennungen oder Prüfwerte, die niemandem etwas sagen.
    if (column === 'password_encrypted' || column.endsWith('_file_id')) return `${label} geändert`;
    if (['blocks', 'layout', 'texts', 'content'].includes(column)) return `${label} geändert`;
    if (column === 'is_cable_default') {
      return entry.newValues[column]
        ? 'Ist jetzt der Standard für Kabel'
        : 'Ist nicht mehr der Standard für Kabel';
    }
    if (column === 'is_default') {
      return entry.newValues[column] ? 'Ist jetzt der Standard' : 'Ist nicht mehr der Standard';
    }
    if (column === 'label_printed') {
      return entry.newValues[column] ? `${label} gedruckt` : `${label} muss neu gedruckt werden`;
    }
    return `${label}: ${show(entry.table, column, entry.oldValues[column])} → ${show(entry.table, column, entry.newValues[column])}`;
  });
}

/** Auch von der Oberfläche benutzt: So heißt der Zustand eines Geräts überall. */
export const conditionLabels = {
  ok: 'Einsatzbereit',
  defective: 'Defekt',
  retired: 'Ausgemustert',
};

/** So heißt die Preisregel in Listen, Formularen und im Verlauf. */
export const pricingLabels: Record<Pricing, string> = {
  daily: 'Jeder Tag voll',
  scale: 'Nach Staffel',
};

const momentFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const moment = (value: string) => `${momentFormat.format(new Date(value))} Uhr`;

function show(table: string, column: string, value: unknown): string {
  if (column === 'interval_months') return intervalText(value as number | null);
  if (column === 'workshop' && !value) return 'im eigenen Haus';
  if (value === null || value === '') return column === 'case_id' ? 'keins' : 'leer';
  if (column.endsWith('_cents')) return formatEuro(Number(value));
  if (/_(kg|cm)$/.test(column)) {
    return `${Number(value).toLocaleString('de-DE')} ${column.slice(-2)}`;
  }
  if (column === 'valid_days') return `${value} Tage`;
  if (table === 'documents' && column === 'status') {
    return documentStatusLabels[value as DocumentStatus];
  }
  if (table === 'services' && column === 'unit') return units[value as keyof typeof units].choice;
  if (column === 'remind_days') return `${value} Tage vorher`;
  if (
    /^((purchased|starts|ends|due|closed|started|ended|issued|decided)_on|valid_until)$/.test(
      column,
    )
  ) {
    return String(value).split('-').reverse().join('.');
  }
  if (/^(starts|ends)_at$/.test(column)) return formatTime(String(value));
  if (table === 'orders' && column === 'kind') {
    return orderKindLabels[value as keyof typeof orderKindLabels];
  }
  if (table === 'orders' && column === 'status') {
    return orderStatusLabels[value as keyof typeof orderStatusLabels];
  }
  if (table === 'repairs' && column === 'status') {
    return repairStatusLabels[value as RepairStatus];
  }
  if (table === 'absences' && column === 'status') {
    return absenceStatusLabels[value as AbsenceStatus];
  }
  if (table === 'absences' && column === 'kind') return absenceKindLabels[value as AbsenceKind];
  if (column === 'employment') return employmentLabels[value as Employment];
  if (column === 'rate_unit') return rateUnitLabels[value as RateUnit];
  if (column === 'break_minutes') return `${value} Minuten`;
  if (/^(started|ended|paused|approved|sent)_at$/.test(column)) return moment(String(value));
  if (column === 'blocks_use') return value ? 'gesperrt' : 'einsatzfähig';
  if (table === 'vehicles' && column === 'kind') return vehicleKindLabels[value as VehicleKind];
  if (column === 'ownership') return ownershipLabels[value as VehicleOwnership];
  if (column === 'taxation') return taxationLabels[value as Taxation];
  if (column === 'pricing') return pricingLabels[value as Pricing];
  if (column === 'condition') {
    return conditionLabels[value as keyof typeof conditionLabels] ?? String(value);
  }
  if (column === 'roles') return roleNames(value as Role[]);
  if (column === 'license_classes') return (value as string[]).join(', ') || 'leer';
  if (Array.isArray(value))
    return value.map((one) => Number(one).toLocaleString('de-DE')).join(' · ');
  if (/^(width|height|margin)$/.test(column)) return `${Number(value).toLocaleString('de-DE')} mm`;
  if (column === 'dpi') return `${value} dpi`;
  if (column === 'counted_only') return value ? 'ja' : 'nein';
  if (column === 'extra_day_factor') return Number(value).toLocaleString('de-DE');
  if (column === 'active' && table === 'cases') return value ? 'im Lager' : 'aufgelöst';
  if (column === 'active' && table !== 'users') return value ? 'im Bestand' : 'ausgelistet';
  if (column === 'active') return value ? 'aktiv' : 'gesperrt';
  // Einträge aus der Zeit, als jede Person genau eine Rolle hatte.
  if (column === 'role') return roleLabels[value as keyof typeof roleLabels] ?? String(value);
  if (column === 'mail_sender') return value === 'own' ? 'eigenes Postfach' : 'CrewStage';
  if (column === 'security') return value === 'tls' ? 'SSL/TLS' : 'STARTTLS';
  return String(value);
}
