import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { createCompany } from '../src/db/company.ts';
import { connectionConfig } from '../src/db/config.ts';
import { createAuth } from '../src/server/auth.ts';
import { passwordLinkUrl } from '../src/server/base-url.ts';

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

const ownerPool = new Pool(connectionConfig('owner'));
const authPool = new Pool(connectionConfig('auth'));
try {
  const { userId } = await createCompany(ownerPool, {
    name: firma.trim(),
    chefName: chef.trim(),
    chefEmail: email,
  });
  const { token, days } = await createAuth(() => authPool).createPasswordLink(userId);
  console.log(
    `Firma angelegt. Mit diesem Link setzt ${chef.trim()} das Passwort, ${days} Tage gültig:`,
  );
  console.log(passwordLinkUrl(token));
} finally {
  await Promise.all([ownerPool.end(), authPool.end()]);
}
