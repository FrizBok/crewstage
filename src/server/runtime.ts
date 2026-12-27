import { pool, withTenant } from '../db/client.ts';
import { createAuditService } from './audit.ts';
import { createAuth } from './auth.ts';
import { createCompaniesService } from './companies.ts';
import { createCompanyService } from './company.ts';
import { createFileService } from './files.ts';
import { createMailService } from './mail.ts';
import { createArticleService } from './stock/articles.ts';
import { createCaseService } from './stock/cases.ts';
import { createDeviceService } from './stock/devices.ts';
import { createLabelService } from './stock/labels.ts';
import { createLookupService } from './stock/lookup.ts';
import { createCategoryService, createLocationService } from './stock/places.ts';
import { createScaleService } from './stock/scale.ts';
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

export const articles = createArticleService({ withTenant, files });
export const devices = createDeviceService({ withTenant });
export const cases = createCaseService({ withTenant });
export const locations = createLocationService({ withTenant });
export const categories = createCategoryService({ withTenant });
export const priceScale = createScaleService({ withTenant });
export const labels = createLabelService({ withTenant });
export const lookup = createLookupService({ withTenant });
