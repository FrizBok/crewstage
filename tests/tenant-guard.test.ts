import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectionConfig } from '../src/db/config.ts';
import { findViolations } from './setup/tenant-guard.ts';

let owner: Client;

beforeAll(async () => {
  owner = new Client(connectionConfig('owner'));
  await owner.connect();
});
afterAll(() => owner.end());

async function violationsWith(ddl: string): Promise<string[]> {
  await owner.query('begin');
  try {
    await owner.query(ddl);
    return await findViolations(owner);
  } finally {
    await owner.query('rollback');
  }
}

describe('Regeln für das Datenbankschema', () => {
  it('werden von allen Tabellen eingehalten', async () => {
    expect(await findViolations(owner)).toEqual([]);
  });

  it('erkennen eine ungeschützte Tabelle', async () => {
    expect(await violationsWith('create table vergessen (id uuid primary key)')).toEqual(
      expect.arrayContaining([
        'vergessen: company_id fehlt oder darf leer sein',
        'vergessen: Firmentrennung ist nicht eingeschaltet',
        'vergessen: genau eine Regel namens tenant_isolation erwartet',
        'vergessen: Änderungsprotokoll fehlt',
      ]),
    );
  });

  it('erkennen eine aufgeweichte Regel', async () => {
    expect(
      await violationsWith('alter policy tenant_isolation on users with check (true)'),
    ).toEqual(['users: Regel tenant_isolation weicht vom Muster ab']);
  });

  it('erkennen einen Verweis, der auf eine fremde Firma zeigen könnte', async () => {
    const table = (reference: string) => `
      create table verweis (
        id uuid primary key,
        company_id uuid not null references companies (id),
        user_id uuid,
        constraint verweis_user ${reference}
      );
      select app.protect_table('verweis')`;
    expect(await violationsWith(table('foreign key (user_id) references users (id)'))).toEqual([
      'verweis: Verweis verweis_user enthält company_id nicht',
    ]);
    expect(
      await violationsWith(
        table('foreign key (company_id, user_id) references users (company_id, id)'),
      ),
    ).toEqual([]);
  });

  it('erkennen eine Sicht, die alle Firmen zeigt', async () => {
    expect(await violationsWith('create view alle as select * from users')).toEqual([
      'alle: Sicht umgeht die Firmentrennung (security_invoker fehlt)',
    ]);
  });
});
