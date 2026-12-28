import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { connectionConfig } from '../db/config.ts';

/**
 * Packt Datenbank und Dateien aller Firmen verschlüsselt in eine Datei: ein restic-Archiv in einem tar.
 * Es ist genauso aufgebaut wie die nächtliche Sicherung. Zurück spielt es deploy/backup.sh.
 */
export async function packBackup({
  password,
  target,
  filesDirectory,
}: {
  password: string;
  target: string;
  filesDirectory: string;
}): Promise<void> {
  const work = await mkdtemp(path.join(path.dirname(target), 'packen-'));
  const dump = path.join(work, 'database.dump');
  const files = path.resolve(filesDirectory);
  const restic = (...args: string[]) =>
    run('restic', ['--quiet', '--no-cache', ...args], {
      RESTIC_REPOSITORY: path.join(work, 'repository'),
      RESTIC_PASSWORD: password,
    });
  try {
    await mkdir(files, { recursive: true });
    const { host, port, database, user, password: login } = connectionConfig('auth');
    await run(
      'pg_dump',
      ['--format=custom', '--compress=none', '--role=crewstage_backup', `--file=${dump}`],
      {
        PGHOST: host,
        PGPORT: String(port),
        PGDATABASE: database,
        PGUSER: user,
        PGPASSWORD: String(login),
      },
    );
    await restic('init');
    await restic('backup', '--host=crewstage', '--tag=crewstage', dump, files);
    await rm(dump);
    await restic('check', '--read-data');
    await run('tar', ['-cf', target, '-C', work, 'repository']);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** Passwörter stehen nur in der Umgebung des Programms, nie in seinem Aufruf. */
function run(
  command: string,
  args: string[],
  settings: Record<string, string | undefined> = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, ...settings },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let messages = '';
    child.stderr.on('data', (chunk) => (messages = (messages + chunk).slice(-2000)));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} endet mit ${code}: ${messages}`)),
    );
  });
}
