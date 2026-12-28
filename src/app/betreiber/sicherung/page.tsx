import { TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import { backup } from '../../../server/runtime.ts';
import { requireOperator } from '../../../server/session.ts';
import { CreateForm, DownloadLink, Waiting } from './parts.tsx';

export const metadata: Metadata = { title: 'Sicherung' };

const time = new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Berlin',
});
const megabytes = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const sizeText = (bytes: number) => `${megabytes.format(Math.max(0.1, bytes / 1024 / 1024))} MB`;

export default async function BackupPage() {
  await requireOperator();
  const state = backup.state();
  const downloads = await backup.downloads();
  return (
    <>
      <h1 className="cs-title-1">Sicherung</h1>
      <div className="app-columns">
        <section className="app-section">
          <p className="app-text cs-muted">
            Eine Sicherung enthält die Daten und Dateien aller Firmen, verschlüsselt in einer Datei.
            Heb sie außerhalb des Servers auf, zum Beispiel auf deinem Rechner und einer Festplatte.
          </p>
          {state.status === 'failed' && (
            <div className="cs-notice cs-notice--danger" role="alert">
              <TriangleAlert className="cs-icon" aria-hidden />
              <p className="cs-notice__text">
                Die Sicherung ist fehlgeschlagen. Versuch es noch einmal. Klappt es wieder nicht,
                steht der Grund im Protokoll der Anwendung auf dem Server.
              </p>
            </div>
          )}
          {state.status === 'ready' && (
            <>
              <h2 className="cs-title-2">Fertig</h2>
              <p className="app-text">
                Die Sicherung liegt eine Stunde bereit. Danach wird sie auf dem Server gelöscht.
              </p>
              <DownloadLink size={sizeText(state.size)} />
              <h2 className="cs-title-2">Neue Sicherung</h2>
            </>
          )}
          {state.status === 'running' ? (
            <Waiting />
          ) : (
            <CreateForm isNext={state.status === 'ready'} />
          )}
        </section>
        <section className="app-section">
          <h2 className="cs-title-2">Zuletzt heruntergeladen</h2>
          {downloads.length === 0 ? (
            <p className="app-text cs-muted">Noch keine Sicherung.</p>
          ) : (
            <ul>
              {downloads.map(({ id, at, size, by }) => (
                <li key={id} className="cs-row">
                  <div className="cs-row__text">
                    <div className="cs-strong">{time.format(at)}</div>
                    <div className="cs-small cs-muted">
                      {by}, {sizeText(size)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
