import type { Metadata } from 'next';
import Link from 'next/link';
import { DateField } from '../../../../components/fields.tsx';
import { type AuditEntry, timeZone } from '../../../../server/audit.ts';
import { auditChanges, auditTitle } from '../../../../server/audit-texts.ts';
import { audit } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';

export const metadata: Metadata = { title: 'Protokoll' };

const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone });
const longDay = new Intl.DateTimeFormat('de-DE', { timeZone, dateStyle: 'full' });
const clock = new Intl.DateTimeFormat('de-DE', { timeZone, hour: 'numeric', minute: '2-digit' });

type Search = Partial<Record<'von' | 'bis' | 'vor', string | string[]>>;

export default async function AuditPage({ searchParams }: { searchParams: Promise<Search> }) {
  const chef = await requirePermission('audit:read');
  const search = await searchParams;
  const now = new Date();
  const today = isoDay.format(now);
  const from = dayOr(search.von, isoDay.format(now.getTime() - 30 * 24 * 60 * 60 * 1000));
  const to = dayOr(search.bis, today);
  const before = /^[0-9a-f-]{36}$/.test(String(search.vor)) ? String(search.vor) : undefined;
  const { entries, hasMore } = await audit.list(tenantOf(chef), { from, to, before });
  return (
    <>
      <section className="app-section">
        <h2 className="cs-title-2">Protokoll</h2>
        <form className="app-filter-dates" action="/einstellungen/protokoll">
          <DateField required name="von" label="Von" defaultValue={from} max={today} />
          <DateField required name="bis" label="Bis" defaultValue={to} max={today} />
          <button className="cs-button cs-button--secondary" type="submit">
            Anzeigen
          </button>
        </form>
      </section>
      {entries.length === 0 && (
        <p className="cs-muted">In diesem Zeitraum hat niemand etwas geändert.</p>
      )}
      {byDay(entries).map(([day, dayEntries]) => (
        <section key={day}>
          <h3 className="cs-title-2">{day}</h3>
          <ul>
            {dayEntries.map((entry) => (
              <li className="cs-row app-row--log" key={entry.id}>
                <div className="cs-row__text app-changes">
                  <div>{auditTitle(entry)}</div>
                  {auditChanges(entry).map((change) => (
                    <div className="cs-small cs-muted" key={change}>
                      {change}
                    </div>
                  ))}
                </div>
                <time className="cs-small cs-muted" dateTime={entry.at.toISOString()}>
                  {clock.format(entry.at)} Uhr
                </time>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {hasMore && (
        <Link
          className="cs-button cs-button--secondary"
          href={{ query: { von: from, bis: to, vor: entries.at(-1)!.id } }}
        >
          Ältere anzeigen
        </Link>
      )}
    </>
  );
}

/** Nimmt nur einen echten Kalendertag, sonst den Ersatz. */
function dayOr(value: string | string[] | undefined, fallback: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const date = new Date(`${value}T00:00:00Z`);
  const isReal = !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  return isReal && date.getUTCFullYear() >= 2000 ? value : fallback;
}

function byDay(entries: AuditEntry[]): [string, AuditEntry[]][] {
  const days = new Map<string, AuditEntry[]>();
  for (const entry of entries) {
    const day = longDay.format(entry.at);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  return [...days];
}
