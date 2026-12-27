const maxEdge = 1600;

/** Verkleinert ein Foto auf dem Gerät. Dabei fallen auch die Ortsangaben im Bild weg. */
export async function shrink(file: File): Promise<File> {
  // from-image dreht Hochformatfotos richtig herum.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  // JPG kennt keine Durchsichtigkeit; ohne Grund würde sie schwarz.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
  if (!blob) throw new Error('Das Bild ließ sich nicht umwandeln');
  return new File([blob], 'foto.jpg', { type: 'image/jpeg' });
}
