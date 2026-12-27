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
