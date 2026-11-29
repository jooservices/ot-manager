CREATE TABLE departments (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    key     TEXT    NOT NULL UNIQUE,
    name    TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    sat_off INTEGER NOT NULL,
    sun_off INTEGER NOT NULL,
    seq     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE employees (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    code      TEXT UNIQUE,
    name      TEXT    NOT NULL,
    dept_id   INTEGER REFERENCES departments (id),
    salary    INTEGER NOT NULL,
    hourly    INTEGER,
    old_codes TEXT    NOT NULL DEFAULT ''
);

CREATE TABLE holidays (
    day  TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    src  TEXT NOT NULL
);

CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE files (
    kind        TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    imported_at TEXT NOT NULL
);

CREATE TABLE ot_rows (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    month INTEGER NOT NULL,
    data  TEXT    NOT NULL
);
CREATE INDEX ot_rows_month ON ot_rows (month);

CREATE TABLE attendance_rows (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    month INTEGER NOT NULL,
    data  TEXT    NOT NULL
);
CREATE INDEX attendance_rows_month ON attendance_rows (month);
