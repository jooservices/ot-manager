-- The approval of the part of an overtime registration that has no attendance (the registration is marked as
-- worked without clocking). Span says which part was approved, so that a later change of the registration or of
-- the attendance does not leave an old approval paying a different part.
CREATE TABLE ot_approvals (
    row_id INTEGER PRIMARY KEY,
    span   TEXT    NOT NULL,
    at     TEXT    NOT NULL
);
