import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { connectionConfig } from '../src/db/config.ts';
import { createAuth } from '../src/server/auth.ts';
import { passwordLinkUrl } from '../src/server/base-url.ts';
import { InputError } from '../src/server/input.ts';
import { formatDateTime } from '../src/server/mail-templates.ts';

const { values } = parseArgs({ options: { name: { type: 'string' }, email: { type: 'string' } } });

const pool = new Pool(connectionConfig('auth'));
try {
  const { token, expiresAt } = await createAuth(() => pool).inviteOperator({
    name: values.name,
    email: values.email,
  });
  console.log(
    `Mit diesem Link legst du dein Passwort fest, gültig bis ${formatDateTime(expiresAt)}:`,
  );
  console.log(passwordLinkUrl(token));
} catch (error) {
  if (!(error instanceof InputError)) throw error;
  console.error(error.message);
  console.error('Aufruf: --name "Vor- und Nachname" --email name@example.com');
  process.exitCode = 1;
} finally {
  await pool.end();
}
