import { and, eq, ne, sql } from 'drizzle-orm';
import { articles, cases, devices } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError } from '../input.ts';
import { codeIn } from './codes.ts';
import { type Actor, type StockOptions, tenantOf } from './shared.ts';

export interface Found {
  type: 'device' | 'case' | 'article';
  id: string;
}

/**
 * Findet ein Teil anhand dessen, was gescannt oder getippt wurde: QR-Code, Kennung vom Etikett,
 * Geräte-ID, Inventarnummer oder Seriennummer.
 */
export async function lookUp(tx: TenantTransaction, text: string): Promise<Found | null> {
  const wanted = text.trim();
  if (!wanted || wanted.length > 500) return null;

  const code = codeIn(wanted);
  if (code) {
    for (const [type, table, isThere] of [
      ['device', devices, undefined],
      ['case', cases, cases.active],
      ['article', articles, undefined],
    ] as const) {
      const [row] = await tx
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.code, code), isThere));
      if (row) return { type, id: row.id };
    }
  }

  const [byTag] = await tx
    .select({ id: devices.id })
    .from(devices)
    .where(and(ne(devices.tag, ''), eq(sql`lower(${devices.tag})`, wanted.toLowerCase())));
  if (byTag) return { type: 'device', id: byTag.id };

  const number = /^(?:nr\.?\s*)?(\d{1,9})$/i.exec(wanted)?.[1];
  if (number) {
    const [row] = await tx
      .select({ id: devices.id })
      .from(devices)
      .where(eq(devices.inventoryNumber, Number(number)));
    if (row) return { type: 'device', id: row.id };
  }

  const bySerial = await tx
    .select({ id: devices.id })
    .from(devices)
    .where(
      and(
        ne(devices.serialNumber, ''),
        eq(sql`lower(${devices.serialNumber})`, wanted.toLowerCase()),
      ),
    )
    .limit(2);
  if (bySerial.length > 1) {
    throw new InputError('text', 'Diese Seriennummer gibt es mehrmals. Nimm die Inventarnummer.');
  }
  return bySerial[0] ? { type: 'device', id: bySerial[0].id } : null;
}

export function createLookupService({ withTenant }: StockOptions) {
  return {
    find: (actor: Actor, text: string) => withTenant(tenantOf(actor), (tx) => lookUp(tx, text)),
  };
}
