import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { createCompany } from '../src/db/company.ts';
import { connectionConfig } from '../src/db/config.ts';

const { values } = parseArgs({
  options: {
    firma: { type: 'string' },
    chef: { type: 'string' },
    email: { type: 'string' },
  },
});

const { firma, chef, email } = values;
if (!firma?.trim() || !chef?.trim() || !email?.includes('@')) {
  console.error(
    'Aufruf: --firma "Name der Firma" --chef "Vor- und Nachname" --email chef@example.com',
  );
  process.exit(1);
}

const pool = new Pool(connectionConfig('owner'));
try {
  const { companyId } = await createCompany(pool, {
    name: firma.trim(),
    chefName: chef.trim(),
    chefEmail: email,
  });
  console.log(`Firma angelegt: ${companyId}`);
} finally {
  await pool.end();
}
