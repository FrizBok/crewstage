import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { companies, files } from '../db/schema.ts';
import type { createWithTenant, TenantContext, TenantTransaction } from '../db/tenant.ts';
import { InputError } from './input.ts';

/** Gilt für Bilder und Dokumente. */
export const maxImageBytes = 5 * 1024 * 1024;

export interface Upload {
  name: string;
  content: Uint8Array;
}

type Replace = (
  tenant: TenantContext,
  field: string,
  upload: Upload | null,
  change: (tx: TenantTransaction, fileId: string | null) => Promise<string | string[] | null>,
) => Promise<void>;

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
   * nur die Änderung. Diese gibt die Kennungen der abgelösten Dateien zurück, die dann gelöscht werden.
   */
  const replaceImage: Replace = (...args) => replace(imageType, ...args);

  /** Dasselbe für Papiere und Belege: ein Bild oder ein PDF. */
  const replaceDocument: Replace = (...args) => replace(documentType, ...args);

  async function replace(
    typeOf: (field: string, content: Uint8Array) => string,
    ...[tenant, field, upload, change]: Parameters<Replace>
  ): Promise<void> {
    const { companyId } = tenant;
    const next = upload && {
      id: randomUUID(),
      ...upload,
      mimeType: typeOf(field, upload.content),
    };

    if (next) {
      await mkdir(path.join(directory, companyId), { recursive: true });
      await writeFile(pathOf(companyId, next.id), next.content, { flag: 'wx' });
    }
    try {
      const previousIds = await withTenant(tenant, async (tx) => {
        if (next) {
          await tx.insert(files).values({
            id: next.id,
            companyId,
            name: next.name.slice(0, 200),
            mimeType: next.mimeType,
            size: next.content.length,
          });
        }
        const previous = [(await change(tx, next?.id ?? null)) ?? []].flat();
        if (previous.length) await tx.delete(files).where(inArray(files.id, previous));
        return previous;
      });
      for (const id of previousIds) await rm(pathOf(companyId, id), { force: true });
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

  /**
   * Für Dateien, die CrewStage selbst erzeugt: store legt sie an und gibt die Kennung zurück. Scheitert
   * run, bleibt nichts auf der Platte liegen.
   */
  async function withGenerated<T>(
    tenant: TenantContext,
    run: (
      tx: TenantTransaction,
      store: (file: Upload & { mimeType: string }) => Promise<string>,
    ) => Promise<T>,
  ): Promise<T> {
    const { companyId } = tenant;
    const written: string[] = [];
    try {
      return await withTenant(tenant, (tx) =>
        run(tx, async ({ name, mimeType, content }) => {
          const id = randomUUID();
          await mkdir(path.join(directory, companyId), { recursive: true });
          written.push(id);
          await writeFile(pathOf(companyId, id), content, { flag: 'wx' });
          await tx
            .insert(files)
            .values({ id, companyId, name: name.slice(0, 200), mimeType, size: content.length });
          return id;
        }),
      );
    } catch (error) {
      for (const id of written) await rm(pathOf(companyId, id), { force: true });
      throw error;
    }
  }

  return { open, replaceImage, replaceDocument, setLogo, withGenerated };
}

/*
 * Beide entscheiden nach dem Inhalt, nicht nach Endung oder Angabe des Browsers. SVG kann Skripte
 * enthalten.
 */

function imageType(field: string, content: Uint8Array): string {
  if (content.length > maxImageBytes) {
    throw new InputError(field, 'Das Bild ist zu groß. Nimm eins mit höchstens 5 MB.');
  }
  const type = knownImageType(content);
  if (!type) throw new InputError(field, 'Nimm ein Bild als PNG, JPG oder WebP.');
  return type;
}

function documentType(field: string, content: Uint8Array): string {
  if (content.length > maxImageBytes) {
    throw new InputError(field, 'Die Datei ist zu groß. Nimm eine mit höchstens 5 MB.');
  }
  const isPdf = Buffer.from(content.subarray(0, 5)).toString('latin1') === '%PDF-';
  const type = isPdf ? 'application/pdf' : knownImageType(content);
  if (!type) throw new InputError(field, 'Nimm ein PDF oder ein Bild als PNG, JPG oder WebP.');
  return type;
}

function knownImageType(content: Uint8Array): string | null {
  const start = Buffer.from(content.subarray(0, 12));
  if (start.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (start.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (start.toString('latin1', 0, 4) === 'RIFF' && start.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}
