import { roleLabels } from '../components/roles.ts';
import type { AuditEntry } from './audit.ts';

/* Übersetzt Protokolleinträge in Sätze. Neue Tabellen und Spalten hier ergänzen. */

const things: Record<string, string> = {
  companies: 'die Firmendaten',
  files: 'eine Datei',
  mail_settings: 'das eigene Postfach',
};

const verbs = { insert: 'angelegt', update: 'geändert', delete: 'gelöscht' };

const columns: Record<string, string> = {
  name: 'Name',
  email: 'E-Mail',
  role: 'Rolle',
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
};

export function auditTitle(entry: AuditEntry): string {
  const actor = entry.actor ?? 'Die Einrichtung auf dem Server';
  const name = entry.subject ?? entry.newValues.name ?? entry.oldValues.name;
  const thing =
    entry.table === 'users'
      ? `den Nutzer ${String(name)}`
      : (things[entry.table] ?? `einen Eintrag in ${entry.table}`);
  return `${actor} hat ${thing} ${verbs[entry.action]}`;
}

/** Eine Zeile je geänderter Angabe. Beim Anlegen und Löschen genügt der Titel. */
export function auditChanges(entry: AuditEntry): string[] {
  if (entry.action !== 'update') return [];
  return Object.keys(entry.newValues).map((column) => {
    const label = columns[column] ?? column;
    // Hier stehen nur Kennungen oder Prüfwerte, die niemandem etwas sagen.
    if (column === 'password_encrypted' || column === 'logo_file_id') return `${label} geändert`;
    return `${label}: ${show(column, entry.oldValues[column])} → ${show(column, entry.newValues[column])}`;
  });
}

function show(column: string, value: unknown): string {
  if (value === null || value === '') return 'leer';
  if (column === 'active') return value ? 'aktiv' : 'gesperrt';
  if (column === 'role') return roleLabels[value as keyof typeof roleLabels] ?? String(value);
  if (column === 'mail_sender') return value === 'own' ? 'eigenes Postfach' : 'CrewStage';
  if (column === 'security') return value === 'tls' ? 'SSL/TLS' : 'STARTTLS';
  return String(value);
}
