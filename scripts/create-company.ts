import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { createCompany } from '../src/db/company.ts';
import { connectionConfig } from '../src/db/config.ts';
import { createAuth } from '../src/server/auth.ts';
import { formatDateTime } from '../src/server/mail-templates.ts';
import { passwordLinkUrl } from '../src/server/base-url.ts';

const { values } = parseArgs({
  options: {
    firma: { type: 'string' },
    chef: { type: 'string' },
    email: { type: 'string' },
    betreiber: { type: 'boolean', default: false },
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
  const auth = createAuth(() => authPool);
  // Nur für den, der CrewStage selbst betreibt, nicht für andere Firmen.
  if (values.betreiber) await auth.makeOperator(userId);
  const { token, expiresAt } = await auth.createPasswordLink(userId);
  console.log(
    `Firma angelegt. Mit diesem Link setzt ${chef.trim()} das Passwort, gültig bis ${formatDateTime(expiresAt)}:`,
  );
  console.log(passwordLinkUrl(token));
} finally {
  await Promise.all([ownerPool.end(), authPool.end()]);
}
