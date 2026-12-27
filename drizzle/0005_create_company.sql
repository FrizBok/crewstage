-- Legt eine Firma mit ihrem ersten Chef an und gibt die Kennung des Chefs zurück. Die Anmelderolle
-- darf sonst nichts an Firmen und Nutzern ändern. Diese Funktion läuft deshalb mit den Rechten des
-- Besitzers und prüft selbst, dass ein Betreiber handelt.
CREATE FUNCTION app.create_company(operator_id uuid, company_name text, chef_name text, chef_email text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  new_company_id uuid := uuidv7();
  chef_id uuid := uuidv7();
BEGIN
  IF NOT EXISTS (SELECT FROM auth.operators WHERE user_id = operator_id) THEN
    RAISE EXCEPTION 'Nur ein Betreiber legt Firmen an' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM set_config('app.company_id', new_company_id::text, true),
          set_config('app.user_id', operator_id::text, true);
  INSERT INTO public.companies (id, name) VALUES (new_company_id, company_name);
  INSERT INTO public.users (id, company_id, name, email, role)
  VALUES (chef_id, new_company_id, chef_name, chef_email, 'chef');
  RETURN chef_id;
END
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app.create_company FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.create_company TO crewstage_auth;
