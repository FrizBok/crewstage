-- Eine Person kann mehrere Rollen haben. Wer schon da ist, behält die eigene. Der Umbau der Spalte
-- löst kein Protokoll aus, denn niemand hat etwas geändert.
ALTER TABLE "users" RENAME COLUMN "role" TO "roles";--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "roles" TYPE "user_role"[] USING ARRAY["roles"];--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_roles_not_empty" CHECK (cardinality("users"."roles") > 0);--> statement-breakpoint
-- Wie bisher, nur mit der neuen Spalte.
CREATE OR REPLACE FUNCTION app.create_company(operator_id uuid, company_name text, chef_name text, chef_email text)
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
  INSERT INTO public.users (id, company_id, name, email, roles)
  VALUES (
    chef_id,
    new_company_id,
    CASE WHEN chef_email IS NULL THEN operator.operator_name ELSE chef_name END,
    coalesce(chef_email, operator.operator_email),
    '{chef}'
  );
  IF chef_email IS NULL THEN
    UPDATE auth.accounts SET user_id = chef_id WHERE id = operator_id;
  END IF;
  RETURN chef_id;
END
$$;
