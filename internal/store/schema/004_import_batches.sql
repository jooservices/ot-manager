-- Each import that adds rows is a batch, so that the rows of the last import can be told from the older ones and removed together.
CREATE TABLE import_batches (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    at   TEXT NOT NULL
);
ALTER TABLE ot_rows ADD COLUMN batch_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attendance_rows ADD COLUMN batch_id INTEGER NOT NULL DEFAULT 0;
