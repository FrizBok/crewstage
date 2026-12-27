import type { Pricing } from './stock/pricing.ts';
import { roleLabels, roleNames } from '../components/roles.ts';
import type { AuditEntry } from './audit.ts';
import { formatTime } from './dates.ts';
import type { Role } from './permissions.ts';
import { formatEuro } from './stock/amounts.ts';

/* Übersetzt Protokolleinträge in Sätze. Neue Tabellen und Spalten hier ergänzen. */

const things: Record<string, string> = {
  companies: 'die Firmendaten',
  files: 'eine Datei',
  mail_settings: 'das eigene Postfach',
  price_scales: 'die Mietstaffel',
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
  daily_price_cents: 'Miete pro Tag',
  pricing: 'Mehrere Tage',
  photo_file_id: 'Foto',
  tag: 'Geräte-ID',
  short_code: 'Kürzel',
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
};

/** Auch von der Oberfläche benutzt: So heißen Art und Stand eines Auftrags überall. */
export const orderKindLabels = { event: 'Veranstaltung', rental: 'Verleih' };
export const orderStatusLabels = {
  tentative: 'Vorgemerkt',
  confirmed: 'Fest gebucht',
  cancelled: 'Abgesagt',
};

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
  if (table === 'bookings' || table === 'issued_items') {
    const item =
      last.article_id && last.device_id ? last.device_id : (last.article_id ?? last.case_id);
    return `${kind} ${item} ${table === 'bookings' ? 'für' : 'auf'} ${last.order_id}`;
  }
  return `${kind} ${last.name}`;
}

const activeLabels: Record<string, string> = { articles: 'Material', cases: 'Case' };

/** Eine Zeile je geänderter Angabe. Beim Anlegen und Löschen genügt der Titel. */
export function auditChanges(entry: AuditEntry): string[] {
  if (entry.action !== 'update') return [];
  return Object.keys(entry.newValues).map((column) => {
    const label = (column === 'active' && activeLabels[entry.table]) || (columns[column] ?? column);
    // Hier stehen nur Kennungen oder Prüfwerte, die niemandem etwas sagen.
    if (column === 'password_encrypted' || column.endsWith('_file_id')) return `${label} geändert`;
    if (column === 'blocks') return `${label} geändert`;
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

function show(table: string, column: string, value: unknown): string {
  if (value === null || value === '') return column === 'case_id' ? 'keins' : 'leer';
  if (column.endsWith('_cents')) return formatEuro(Number(value));
  if (/^(purchased|starts|ends)_on$/.test(column)) {
    return String(value).split('-').reverse().join('.');
  }
  if (/^(starts|ends)_at$/.test(column)) return formatTime(String(value));
  if (table === 'orders' && column === 'kind') {
    return orderKindLabels[value as keyof typeof orderKindLabels];
  }
  if (table === 'orders' && column === 'status') {
    return orderStatusLabels[value as keyof typeof orderStatusLabels];
  }
  if (column === 'pricing') return pricingLabels[value as Pricing];
  if (column === 'condition') {
    return conditionLabels[value as keyof typeof conditionLabels] ?? String(value);
  }
  if (column === 'roles') return roleNames(value as Role[]);
  if (Array.isArray(value))
    return value.map((one) => Number(one).toLocaleString('de-DE')).join(' · ');
  if (/^(width|height|margin)$/.test(column)) return `${Number(value).toLocaleString('de-DE')} mm`;
  if (column === 'dpi') return `${value} dpi`;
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
