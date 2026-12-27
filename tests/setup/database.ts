import { existsSync } from 'node:fs';
import { Client } from 'pg';
import { connectionConfig } from '../../src/db/config.ts';
import { prepareDatabase } from '../../src/db/migrate.ts';

/** Jeder Testlauf bekommt eine eigene, frische Datenbank im laufenden PostgreSQL (npm run db:up). */
export default async function setup() {
  if (existsSync('.env')) process.loadEnvFile('.env');

  const admin = new Client({ ...connectionConfig('admin'), database: 'postgres' });
  await admin.connect();
  const name = `crewstage_test_${process.pid}_${Date.now()}`;
  await admin.query(`create database ${name}`);
  process.env.DB_NAME = name;

  const drop = async () => {
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  };
  try {
    await prepareDatabase();
    // Ein zweiter Lauf muss folgenlos bleiben, denn jeder Serverstart führt die Migration aus.
    await prepareDatabase();
  } catch (error) {
    await drop();
    throw error;
  }
  return drop;
}
