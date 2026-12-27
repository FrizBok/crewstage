import type { Upload } from './files.ts';

/** Eine Datei aus einem Formular. Ein leeres Dateifeld schickt der Browser als leere Datei mit. */
export async function uploadFrom(data: FormData, field: string): Promise<Upload | null> {
  const file = data.get(field);
  if (!(file instanceof File) || file.size === 0) return null;
  return { name: file.name, content: new Uint8Array(await file.arrayBuffer()) };
}
