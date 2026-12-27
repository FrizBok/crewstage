/**
 * Adresse, unter der CrewStage erreichbar ist, für Links in E-Mails und auf der Kommandozeile.
 * Kommt bewusst aus der Konfiguration und nicht aus der Anfrage: Deren Host-Angabe lässt sich fälschen.
 */
export function baseUrl(): string {
  const site = process.env.SITE_ADDRESS ?? '';
  // ":80" heißt lokaler Betrieb ohne eigene Domain.
  if (!site || site.startsWith(':')) return `http://localhost:${process.env.HTTP_PORT ?? 8080}`;
  return site.includes('://') ? site : `https://${site}`;
}

export const passwordLinkUrl = (token: string) => `${baseUrl()}/passwort/${token}`;
