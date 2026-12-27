SELECT app.protect_table(name) FROM unnest(
  ARRAY['employees', 'qualifications', 'absences', 'time_entries']::regclass[]
) AS name;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON employees, qualifications, absences, time_entries
  TO crewstage_app;
