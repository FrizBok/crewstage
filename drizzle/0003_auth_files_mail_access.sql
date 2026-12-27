GRANT USAGE ON SCHEMA public, app, auth TO crewstage_auth;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_company_id() TO crewstage_auth;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth TO crewstage_auth;
--> statement-breakpoint

-- Bei der Anmeldung ist die Firma noch unbekannt. Deshalb liest crewstage_auth Nutzer und
-- Firmennamen über alle Firmen hinweg, darf dort aber nichts ändern.
CREATE POLICY auth_lookup ON users FOR SELECT TO crewstage_auth USING (true);
--> statement-breakpoint
CREATE POLICY auth_lookup ON companies FOR SELECT TO crewstage_auth USING (true);
--> statement-breakpoint
GRANT SELECT ON users TO crewstage_auth;
--> statement-breakpoint
GRANT SELECT (id, name) ON companies TO crewstage_auth;
--> statement-breakpoint

SELECT app.protect_table('files');
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON files TO crewstage_app;
--> statement-breakpoint
SELECT app.protect_table('mail_settings');
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON mail_settings TO crewstage_app;

--> statement-breakpoint
-- Legt eine Firma mit ihrem ersten Chef an und gibt dessen Kennung zurück. Ohne Angaben zum Chef
-- wird es die eigene Firma des Betreibers, und sein Login gilt dort mit. Die Anmelderolle darf sonst
-- nichts an Firmen und Nutzern ändern. Diese Funktion läuft deshalb mit den Rechten des Besitzers
-- und prüft selbst, dass ein Betreiber handelt.
CREATE FUNCTION app.create_company(operator_id uuid, company_name text, chef_name text, chef_email text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  operator auth.accounts;
  new_company_id uuid := uuidv7();
  chef_id uuid := uuidv7();
BEGIN
  -- Die Sperre verhindert, dass doppeltes Absenden zwei eigene Firmen anlegt.
  SELECT * INTO operator FROM auth.accounts
   WHERE id = operator_id AND operator_email IS NOT NULL
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nur ein Betreiber legt Firmen an' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF chef_email IS NULL AND operator.user_id IS NOT NULL THEN
    RAISE EXCEPTION 'Die eigene Firma gibt es schon' USING ERRCODE = 'unique_violation';
  END IF;

  PERFORM set_config('app.company_id', new_company_id::text, true),
          set_config('app.user_id', operator_id::text, true);
  INSERT INTO public.companies (id, name) VALUES (new_company_id, company_name);
  INSERT INTO public.users (id, company_id, name, email, role)
  VALUES (
    chef_id,
    new_company_id,
    CASE WHEN chef_email IS NULL THEN operator.operator_name ELSE chef_name END,
    coalesce(chef_email, operator.operator_email),
    'chef'
  );
  IF chef_email IS NULL THEN
    UPDATE auth.accounts SET user_id = chef_id WHERE id = operator_id;
  END IF;
  RETURN chef_id;
END
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app.create_company FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.create_company TO crewstage_auth;
