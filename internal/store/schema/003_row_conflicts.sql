-- A row of an import that has the same key as a stored row but other content is not imported; the stored row
-- keeps the content of the file here, as JSON, until the person decides.
ALTER TABLE ot_rows ADD COLUMN conflict TEXT NOT NULL DEFAULT '';
ALTER TABLE attendance_rows ADD COLUMN conflict TEXT NOT NULL DEFAULT '';
