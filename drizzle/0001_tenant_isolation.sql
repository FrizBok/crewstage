CREATE SCHEMA app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public, app TO crewstage_app;
--> statement-breakpoint
-- Beide liefern NULL, wenn nichts gesetzt ist. Damit passt keine Zeile und jeder Zugriff geht leer aus.
CREATE FUNCTION app.current_company_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE
RETURN nullif(current_setting('app.company_id', true), '')::uuid;
--> statement-breakpoint
CREATE FUNCTION app.current_user_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE
RETURN nullif(current_setting('app.user_id', true), '')::uuid;
--> statement-breakpoint
-- Ersetzt die Werte aller Spalten, die auf _encrypted enden, durch einen nichtssagenden Kurzwert.
CREATE FUNCTION app.mask_secrets(record jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE PARALLEL SAFE
RETURN record || coalesce((
  SELECT jsonb_object_agg(key, '#' || left(encode(sha256(convert_to(value #>> '{}', 'UTF8')), 'hex'), 8))
    FROM jsonb_each(record)
   WHERE key LIKE '%\_encrypted' AND value <> 'null'::jsonb), '{}'::jsonb);
--> statement-breakpoint
-- Schreibt das Änderungsprotokoll. Läuft mit den Rechten des Besitzers, damit die Anwendung
-- selbst keine Einträge anlegen, ändern oder löschen darf.
CREATE FUNCTION app.write_audit_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  before jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
  after jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
  current_row jsonb := coalesce(after, before);
  before_changes jsonb;
  after_changes jsonb;
BEGIN
  -- Verschlüsselte Zugangsdaten gehören nicht ins Protokoll; dass sie sich ändern, schon.
  before := app.mask_secrets(before);
  after := app.mask_secrets(after);
  before_changes := before;
  after_changes := after;

  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(key, before -> key), jsonb_object_agg(key, value)
      INTO before_changes, after_changes
      FROM jsonb_each(after)
     WHERE key <> 'updated_at' AND value IS DISTINCT FROM before -> key;
    IF after_changes IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  INSERT INTO public.audit_log
    (company_id, actor_user_id, table_name, row_id, action, old_values, new_values)
  VALUES (
    (current_row ->> CASE WHEN TG_TABLE_NAME = 'companies' THEN 'id' ELSE 'company_id' END)::uuid,
    app.current_user_id(),
    TG_TABLE_NAME,
    (current_row ->> 'id')::uuid,
    lower(TG_OP),
    before_changes,
    after_changes
  );
  RETURN NULL;
END
$$;
--> statement-breakpoint
-- Für jede neue Tabelle einmal aufrufen: Firmentrennung und Änderungsprotokoll.
CREATE FUNCTION app.protect_table(target regclass) RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', target);
  -- FORCE: gilt auch für den Besitzer der Tabelle.
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', target);
  EXECUTE format(
    'CREATE POLICY tenant_isolation ON %s
       USING (company_id = (SELECT app.current_company_id()))
       WITH CHECK (company_id = (SELECT app.current_company_id()))', target);
  EXECUTE format(
    'CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON %s
       FOR EACH ROW EXECUTE FUNCTION app.write_audit_log()', target);
END
$$;
--> statement-breakpoint
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_company_id(), app.current_user_id() TO crewstage_app;
--> statement-breakpoint

-- companies ist die einzige Tabelle ohne company_id; hier ist die eigene Kennung die Firma.
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE companies FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON companies
  USING (id = (SELECT app.current_company_id()))
  WITH CHECK (id = (SELECT app.current_company_id()));
--> statement-breakpoint
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON companies
  FOR EACH ROW EXECUTE FUNCTION app.write_audit_log();
--> statement-breakpoint
GRANT SELECT, UPDATE ON companies TO crewstage_app;
--> statement-breakpoint

-- Nutzer werden gesperrt, nicht gelöscht: Stunden und Protokoll verweisen auf sie.
SELECT app.protect_table('users');
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON users TO crewstage_app;
--> statement-breakpoint

-- Das Protokoll protokolliert sich nicht selbst und ist für die Anwendung nur lesbar.
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON audit_log
  USING (company_id = (SELECT app.current_company_id()))
  WITH CHECK (company_id = (SELECT app.current_company_id()));
--> statement-breakpoint
GRANT SELECT ON audit_log TO crewstage_app;
