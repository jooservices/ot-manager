-- The fingerprint (SHA-256) of every file imported, so that the same file is not imported twice.
CREATE TABLE import_hashes (
    kind     TEXT    NOT NULL,
    hash     TEXT    NOT NULL,
    name     TEXT    NOT NULL,
    at       TEXT    NOT NULL,
    batch_id INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (kind, hash)
);
