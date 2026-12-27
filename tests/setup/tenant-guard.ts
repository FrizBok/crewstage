import type { ClientBase } from 'pg';

/** Prüft das Datenbankschema gegen die Regeln aus docs/plaene/phase-1-fundament.md. */
export async function findViolations(client: ClientBase): Promise<string[]> {
  const { rows } = await client.query<{ violation: string }>(`
    with tables as (
      select c.oid, c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
    ),
    company_column as (
      select attrelid, attnum, attnotnull from pg_attribute
      where attname = 'company_id' and not attisdropped
    )
    select relname || ': company_id fehlt oder darf leer sein' as violation
      from tables t left join company_column c on c.attrelid = t.oid
     where relname <> 'companies' and c.attnotnull is not true
    union all
    select relname || ': Firmentrennung ist nicht eingeschaltet'
      from tables where not (relrowsecurity and relforcerowsecurity)
    union all
    select relname || ': genau eine Regel namens tenant_isolation erwartet'
      from tables t
     where (select array_agg(polname::text) from pg_policy where polrelid = t.oid)
           is distinct from array['tenant_isolation']
    union all
    select relname || ': Regel tenant_isolation weicht vom Muster ab'
      from tables t join pg_policy p on p.polrelid = t.oid
     where array[pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)]
           is distinct from array_fill(
             format('(%s = ( SELECT app.current_company_id() AS current_company_id))',
               case when relname = 'companies' then 'id' else 'company_id' end), array[2])
        or p.polcmd <> '*' or not p.polpermissive or p.polroles <> array[0::oid]
    union all
    select relname || ': Änderungsprotokoll fehlt'
      from tables t
     where relname <> 'audit_log'
       and not exists (
         select from pg_trigger
         where tgrelid = t.oid and tgfoid = 'app.write_audit_log'::regproc and tgenabled = 'O')
    union all
    select t.relname || ': Verweis ' || f.conname || ' enthält company_id nicht'
      from pg_constraint f
      join tables t on t.oid = f.conrelid
      join tables target on target.oid = f.confrelid and target.relname <> 'companies'
      left join company_column here on here.attrelid = f.conrelid
      left join company_column there on there.attrelid = f.confrelid
     where f.contype = 'f'
       and not exists (
         select from unnest(f.conkey, f.confkey) as pair(h, th)
         where pair.h = here.attnum and pair.th = there.attnum)
    union all
    select c.relname || ': Sicht umgeht die Firmentrennung (security_invoker fehlt)'
      from pg_class c
     where c.relnamespace = 'public'::regnamespace
       and (c.relkind = 'm'
         or c.relkind = 'v' and not coalesce(c.reloptions && array['security_invoker=true', 'security_invoker=on'], false))
    union all
    select rolname || ': Rolle kann die Firmentrennung umgehen'
      from pg_roles
     where rolname in ('crewstage_app', 'crewstage_owner') and (rolsuper or rolbypassrls)
    order by 1`);
  return rows.map((row) => row.violation);
}
