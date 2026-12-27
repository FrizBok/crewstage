import { pool, withTenant } from '../db/client.ts';
import { createAuditService } from './audit.ts';
import { createAuth } from './auth.ts';
import { createCompaniesService } from './companies.ts';
import { createCompanyService } from './company.ts';
import { createFileService } from './files.ts';
import { createMailService } from './mail.ts';
import { createUserService } from './users.ts';

/* Die Dienste der laufenden Anwendung. Tests bauen sich eigene. */

export const auth = createAuth(() => pool('auth'));
export const team = createUserService({ withTenant, auth });
export const companies = createCompaniesService({ getPool: () => pool('auth'), auth });
export const company = createCompanyService({ withTenant });
export const audit = createAuditService({ withTenant });
export const mail = createMailService({
  withTenant,
  getSystemPool: () => pool('auth'),
  allowPrivateHosts: process.env.MAIL_ALLOW_PRIVATE_HOSTS === 'true',
});
export const files = createFileService({
  withTenant,
  directory: process.env.FILES_DIR ?? '.data/files',
});
