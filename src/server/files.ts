import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { companies, files } from '../db/schema.ts';
import type { createWithTenant, TenantContext, TenantTransaction } from '../db/tenant.ts';
import { InputError } from './input.ts';

export const maxImageBytes = 5 * 1024 * 1024;

export interface Upload {
  name: string;
  content: Uint8Array;
}

export type FileService = ReturnType<typeof createFileService>;

interface Options {
  withTenant: ReturnType<typeof createWithTenant>;
  directory: string;
}

/**
 * Dateien liegen als <Ordner>/<Firma>/<Kennung> auf der Platte, die Angaben dazu in der Tabelle files.
 * Gelesen wird nur, was die Datenbank für die eigene Firma findet; der Dateiname vom Gerät des Nutzers
 * kommt nie in einen Pfad.
 */
export function createFileService({ withTenant, directory }: Options) {
  const pathOf = (companyId: string, id: string) => path.join(directory, companyId, id);

  async function open(tenant: TenantContext, id: string) {
    const [file] = await withTenant(tenant, (tx) =>
      tx.select().from(files).where(eq(files.id, id)),
    );
    if (!file) return null;
    return { mimeType: file.mimeType, content: await readFile(pathOf(file.companyId, file.id)) };
  }

  /**
   * Speichert eine neue Datei zusammen mit der Änderung, die auf sie verweist. Ohne Datei (null) läuft
   * nur die Änderung. Diese gibt die Kennung der abgelösten Datei zurück, die dann gelöscht wird.
   */
  async function replaceImage(
    tenant: TenantContext,
    field: string,
    upload: Upload | null,
    change: (tx: TenantTransaction, fileId: string | null) => Promise<string | null>,
  ): Promise<void> {
    const { companyId } = tenant;
    const next = upload && {
      id: randomUUID(),
      ...upload,
      mimeType: imageType(field, upload.content),
    };

    if (next) {
      await mkdir(path.join(directory, companyId), { recursive: true });
      await writeFile(pathOf(companyId, next.id), next.content, { flag: 'wx' });
    }
    try {
      const previousId = await withTenant(tenant, async (tx) => {
        if (next) {
          await tx.insert(files).values({
            id: next.id,
            companyId,
            name: next.name.slice(0, 200),
            mimeType: next.mimeType,
            size: next.content.length,
          });
        }
        const previous = await change(tx, next?.id ?? null);
        if (previous) await tx.delete(files).where(eq(files.id, previous));
        return previous;
      });
      if (previousId) await rm(pathOf(companyId, previousId), { force: true });
    } catch (error) {
      if (next) await rm(pathOf(companyId, next.id), { force: true });
      throw error;
    }
  }

  /** Speichert ein neues Firmenlogo oder entfernt es (null). Das bisherige wird gelöscht. */
  async function setLogo(tenant: TenantContext, upload: Upload | null): Promise<void> {
    await replaceImage(tenant, 'logo', upload, async (tx, logoFileId) => {
      const [company] = await tx
        .select({ logoFileId: companies.logoFileId })
        .from(companies)
        .for('update');
      await tx.update(companies).set({ logoFileId });
      return company?.logoFileId ?? null;
    });
  }

  return { open, replaceImage, setLogo };
}

/** Entscheidet nach dem Inhalt, nicht nach Endung oder Angabe des Browsers. SVG kann Skripte enthalten. */
function imageType(field: string, content: Uint8Array): string {
  if (content.length > maxImageBytes) {
    throw new InputError(field, 'Das Bild ist zu groß. Nimm eins mit höchstens 5 MB.');
  }
  const start = Buffer.from(content.subarray(0, 12));
  if (start.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (start.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (start.toString('latin1', 0, 4) === 'RIFF' && start.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  throw new InputError(field, 'Nimm ein Bild als PNG, JPG oder WebP.');
}
