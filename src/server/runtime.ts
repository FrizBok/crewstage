import { pool, withTenant } from '../db/client.ts';
import { createAuditService } from './audit.ts';
import { createAuth } from './auth.ts';
import { createBackupService } from './backup.ts';
import { packBackup } from './backup-pack.ts';
import { createCompaniesService } from './companies.ts';
import { createCompanyService } from './company.ts';
import { createDeadlineService } from './deadlines/deadlines.ts';
import { createDocumentService } from './documents/documents.ts';
import { createLogoLoader } from './documents/logo.ts';
import { createDocumentMailService } from './documents/mail.ts';
import { createNumberService } from './documents/numbers.ts';
import { createServiceService } from './documents/services.ts';
import { createTemplateService } from './documents/templates.ts';
import { createFileService } from './files.ts';
import { createEntryService } from './fleet/entries.ts';
import { createVehicleService } from './fleet/vehicles.ts';
import { createMailService } from './mail.ts';
import { createBookingService } from './orders/bookings.ts';
import { createCrewService } from './orders/crew.ts';
import { createCustomerService } from './orders/customers.ts';
import { createLoadingService } from './orders/loading.ts';
import { createOrderService } from './orders/orders.ts';
import { createOrderVehicleService } from './orders/vehicles.ts';
import { createAbsenceService } from './staff/absences.ts';
import { createHoursService } from './staff/hours.ts';
import { createPeopleService } from './staff/people.ts';
import { createArticleService } from './stock/articles.ts';
import { createCaseService } from './stock/cases.ts';
import { createDeviceService } from './stock/devices.ts';
import { createLabelTemplateService } from './stock/label-templates.ts';
import { createLabelService } from './stock/labels.ts';
import { createLookupService } from './stock/lookup.ts';
import { createCategoryService, createLocationService } from './stock/places.ts';
import { createScaleService } from './stock/scale.ts';
import { today } from './today.ts';
import { createUserService } from './users.ts';
import { createRepairEntryService } from './workshop/entries.ts';
import { createRepairService } from './workshop/repairs.ts';

/* Die Dienste der laufenden Anwendung. Tests bauen sich eigene. */

export const auth = createAuth(() => pool('auth'));
export const team = createUserService({ withTenant, auth });
export const companies = createCompaniesService({ getPool: () => pool('auth'), auth });
export const backup = createBackupService({
  getPool: () => pool('auth'),
  pack: (password, target) =>
    packBackup({ password, target, filesDirectory: process.env.FILES_DIR ?? '.data/files' }),
});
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
export const devices = createDeviceService({ withTenant, today });
export const cases = createCaseService({ withTenant });
export const locations = createLocationService({ withTenant });
export const categories = createCategoryService({ withTenant });
export const priceScale = createScaleService({ withTenant });
export const labels = createLabelService({ withTenant });
export const labelTemplates = createLabelTemplateService({ withTenant });
export const lookup = createLookupService({ withTenant });

export const customers = createCustomerService({ withTenant });
export const orders = createOrderService({ withTenant, today });
export const bookings = createBookingService({ withTenant, today });
export const loading = createLoadingService({ withTenant, today });
export const orderVehicles = createOrderVehicleService({ withTenant, today });
export const crew = createCrewService({ withTenant, today });

export const vehicles = createVehicleService({ withTenant, today, files });
export const vehicleEntries = createEntryService({ withTenant, today, files });
export const deadlines = createDeadlineService({ withTenant, today, files });

export const repairs = createRepairService({ withTenant, today, files });
export const repairEntries = createRepairEntryService({ withTenant, today, files });

export const people = createPeopleService({ withTenant, today, files });
export const absences = createAbsenceService({ withTenant, today });
export const hours = createHoursService({ withTenant, now: () => new Date() });

/** Auch die Vorschau der Vorlagen zeigt es. */
export const loadLogo = createLogoLoader({ withTenant, files });
export const services = createServiceService({ withTenant });
export const templates = createTemplateService({ withTenant, today, loadLogo });
export const numbers = createNumberService({ withTenant, today });
export const documents = createDocumentService({ withTenant, today, files, loadLogo });
export const documentMail = createDocumentMailService({
  documents,
  orders,
  company,
  mail,
  loadLogo,
});
