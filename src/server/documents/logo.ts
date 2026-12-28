import sharp from 'sharp';
import { companies } from '../../db/schema.ts';
import type { createWithTenant, TenantContext } from '../../db/tenant.ts';
import type { FileService } from '../files.ts';

export interface Logo {
  fileId: string;
  /** Immer PNG, richtig herum gedreht und nicht größer als nötig. pdfkit kann kein WebP. */
  png: Buffer;
  width: number;
  height: number;
}

const maxCached = 20;

/** Das Firmenlogo für Belege. Ein neues Logo hat eine neue Kennung, deshalb reicht einmal umwandeln. */
export function createLogoLoader({
  withTenant,
  files,
}: {
  withTenant: ReturnType<typeof createWithTenant>;
  files: FileService;
}) {
  const cached = new Map<string, Logo>();

  return async function loadLogo(tenant: TenantContext): Promise<Logo | null> {
    const [company] = await withTenant(tenant, (tx) =>
      tx.select({ fileId: companies.logoFileId }).from(companies),
    );
    const fileId = company?.fileId;
    if (!fileId) return null;
    const known = cached.get(fileId);
    if (known) return known;
    const file = await files.open(tenant, fileId);
    if (!file) return null;
    const { data, info } = await sharp(file.content)
      .rotate()
      .resize({ width: 1200, height: 600, fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer({ resolveWithObject: true });
    const logo = { fileId, png: data, width: info.width, height: info.height };
    if (cached.size >= maxCached) cached.delete(cached.keys().next().value!);
    cached.set(fileId, logo);
    return logo;
  };
}

export type LoadLogo = ReturnType<typeof createLogoLoader>;

/** Für die E-Mail: höchstens 220 x 64 Punkte, doppelt aufgelöst, auf Weiß mit etwas Rand. */
export async function mailLogo({ png }: Logo) {
  const margin = 16;
  const { data, info } = await sharp(png)
    .resize({ width: 440 - 2 * margin, height: 128 - 2 * margin, fit: 'inside' })
    .flatten({ background: '#ffffff' })
    .extend({ top: margin, bottom: margin, left: margin, right: margin, background: '#ffffff' })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { content: data, width: Math.round(info.width / 2), height: Math.round(info.height / 2) };
}
