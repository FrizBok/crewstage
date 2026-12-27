import { prepareDatabase } from '../src/db/migrate.ts';

await prepareDatabase();
console.log('Datenbank ist auf dem neuesten Stand.');
