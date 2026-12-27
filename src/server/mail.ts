import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { companies, mailSender, mailSettings, systemMail } from '../db/schema.ts';
import type { createWithTenant, TenantContext } from '../db/tenant.ts';
import { InputError, optionalText } from './input.ts';
import {
  deliver,
  type Mail,
  sealAccess,
  type SmtpAccess,
  type SmtpInput,
  withoutPassword,
} from './smtp.ts';

export type Sender = (typeof mailSender.enumValues)[number];

interface Options {
  withTenant: ReturnType<typeof createWithTenant>;
  /** Datenbankzugang "auth": Dort liegt der Zugang von CrewStage, den keine Firma lesen kann. */
  getSystemPool: () => Pool;
  /** Mailserver im eigenen Netz zulassen, für Tests und Betrieb im Haus. */
  allowPrivateHosts?: boolean;
}

const systemContext = 'crewstage';

/**
 * Zwei Wege: Einladungen und Passwort-Mails gehen immer über den zentralen Zugang von CrewStage.
 * Mails einer Firma an ihre Kunden gehen über denselben Zugang, mit dem Namen der Firma und ihrer
 * Antwortadresse, oder über das eigene Postfach der Firma. Das entscheidet die Firma selbst.
 */
export function createMailService({
  withTenant,
  getSystemPool,
  allowPrivateHosts = false,
}: Options) {
  const options = { allowPrivateHosts };
  let connected: NodePgDatabase | undefined;
  const systemDb = () => (connected ??= drizzle(getSystemPool(), { casing: 'snake_case' }));

  const loadSystem = async () => (await systemDb().select().from(systemMail))[0] ?? null;

  const system = {
    async settings(): Promise<(SmtpAccess & { imprint: string }) | null> {
      const stored = await loadSystem();
      return stored && { ...withoutPassword(stored), imprint: stored.imprint };
    },

    async save(input: SmtpInput & { imprint: unknown }): Promise<void> {
      const access = sealAccess(input, await loadSystem(), systemContext);
      const row = { ...access, imprint: optionalText('imprint', input.imprint, 300) };
      await systemDb()
        .insert(systemMail)
        .values(row)
        .onConflictDoUpdate({ target: systemMail.id, set: row });
    },

    /** Liefert false, solange kein Zugang eingerichtet ist. */
    async send(mail: Mail & { fromName?: string; replyTo?: string }): Promise<boolean> {
      const stored = await loadSystem();
      if (!stored) return false;
      await deliver(stored, systemContext, mail, options);
      return true;
    },
  };

  const loadOwn = (tenant: TenantContext) =>
    withTenant(tenant, async (tx) => (await tx.select().from(mailSettings))[0] ?? null);

  const loadCompany = (tenant: TenantContext) =>
    withTenant(tenant, async (tx) => (await tx.select().from(companies))[0]!);

  const company = {
    async settings(tenant: TenantContext) {
      const [{ mailSender: sender }, own] = await Promise.all([
        loadCompany(tenant),
        loadOwn(tenant),
      ]);
      return { sender, own: own && withoutPassword(own) };
    },

    /** Speichert das eigene Postfach und verschickt ab dann darüber. */
    async useOwn(tenant: TenantContext, input: SmtpInput): Promise<void> {
      const row = sealAccess(input, await loadOwn(tenant), tenant.companyId);
      await withTenant(tenant, async (tx) => {
        await tx
          .insert(mailSettings)
          .values({ companyId: tenant.companyId, ...row })
          .onConflictDoUpdate({ target: mailSettings.companyId, set: row });
        await tx.update(companies).set({ mailSender: 'own' });
      });
    },

    /** Verschickt wieder über CrewStage und vergisst den eigenen Zugang samt Passwort. */
    async useCrewStage(tenant: TenantContext): Promise<void> {
      await withTenant(tenant, async (tx) => {
        await tx.update(companies).set({ mailSender: 'crewstage' });
        await tx.delete(mailSettings);
      });
    },

    /** Liefert false, wenn die Firma über CrewStage verschickt und dort noch kein Zugang steht. */
    async send(tenant: TenantContext, mail: Mail): Promise<boolean> {
      const own = await loadCompany(tenant);
      const replyTo = own.email || undefined;
      if (own.mailSender === 'crewstage') {
        return system.send({ ...mail, fromName: own.name, replyTo });
      }
      const stored = await loadOwn(tenant);
      if (!stored) throw new InputError('form', 'Trag zuerst das eigene Postfach ein.');
      await deliver(stored, tenant.companyId, mail, options);
      return true;
    },
  };

  return { system, company };
}

export type MailService = ReturnType<typeof createMailService>;
