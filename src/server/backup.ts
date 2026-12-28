import { desc, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';
import type { Pool } from 'pg';
import { accounts, backupDownloads } from '../db/schema.ts';
import type { Operator } from './auth.ts';
import { InputError } from './input.ts';
import { checkNewPassword } from './password.ts';

/** So lange liegt eine fertige Sicherung zum Herunterladen bereit. */
const keepFor = 60 * 60 * 1000;

export type BackupState =
  { status: 'none' | 'running' | 'failed' } | { status: 'ready'; name: string; size: number };

interface Job {
  state: BackupState;
  directory?: string;
}

// Seiten, Aktionen und Schnittstellen können eigene Kopien dieses Moduls haben und müssen sich einig sein.
const store = globalThis as typeof globalThis & { crewstageBackup?: Job };

/** Sicherung von Hand: Der Betreiber erstellt sie, lädt sie herunter und hebt sie selbst auf. */
export function createBackupService({
  getPool,
  pack,
}: {
  /** Datenbankzugang "auth", dort steht, wer wann heruntergeladen hat. */
  getPool: () => Pool;
  pack: (password: string, target: string) => Promise<void>;
}) {
  const db = () => drizzle(getPool(), { casing: 'snake_case' });
  const job = (): Job => (store.crewstageBackup ??= { state: { status: 'none' } });

  /** Kehrt sofort zurück. Das Packen kann länger dauern, als ein Browser oder Proxy wartet. */
  function start(input: Record<'password' | 'repeat', unknown>): Promise<void> {
    const password = checkNewPassword('password', input.password);
    if (input.repeat !== password) {
      throw new InputError('repeat', 'Die beiden Passwörter sind verschieden.');
    }
    const previous = job();
    if (previous.state.status === 'running') {
      throw new InputError('form', 'Es wird schon eine Sicherung erstellt.');
    }
    const current: Job = { state: { status: 'running' } };
    store.crewstageBackup = current;
    return create(current, previous, password.normalize('NFC'));
  }

  async function create(current: Job, previous: Job, password: string): Promise<void> {
    try {
      await discard(previous);
      current.directory = await mkdtemp(path.join(tmpdir(), 'crewstage-sicherung-'));
      const name = `crewstage-${fileTime(new Date())}.tar`;
      const target = path.join(current.directory, name);
      await pack(password, target);
      current.state = { status: 'ready', name, size: (await stat(target)).size };
      setTimeout(() => {
        current.state = { status: 'none' };
        void discard(current);
      }, keepFor).unref();
    } catch (error) {
      console.error('Sicherung fehlgeschlagen:', error);
      current.state = { status: 'failed' };
      await discard(current);
    }
  }

  async function discard({ directory }: Job): Promise<void> {
    if (directory) await rm(directory, { recursive: true, force: true });
  }

  /** Die fertige Datei. Vermerkt wird der Abruf erst, wenn sie ganz gelesen ist. */
  function open(operator: Operator): { name: string; size: number; content: Readable } | null {
    const { state, directory } = job();
    if (state.status !== 'ready' || !directory) return null;
    const content = createReadStream(path.join(directory, state.name));
    content.once('end', () => {
      db()
        .insert(backupDownloads)
        .values({ accountId: operator.accountId, size: state.size })
        .catch((error) => console.error('Abruf der Sicherung nicht vermerkt:', error));
    });
    return { name: state.name, size: state.size, content };
  }

  const downloads = () =>
    db()
      .select({
        id: backupDownloads.id,
        at: backupDownloads.at,
        size: backupDownloads.size,
        by: accounts.operatorName,
      })
      .from(backupDownloads)
      .innerJoin(accounts, eq(accounts.id, backupDownloads.accountId))
      .orderBy(desc(backupDownloads.at))
      .limit(5);

  return { start, state: () => job().state, open, downloads };
}

/** Ortszeit in einer Form, die sich in jedem Dateinamen verträgt: 2026-12-28_0615 */
function fileTime(date: Date): string {
  const text = date.toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' });
  return text.slice(0, 16).replace(' ', '_').replace(':', '');
}
