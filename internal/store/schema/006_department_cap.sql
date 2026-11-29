-- The daily cap on overtime of an ordinary day for the people of a department, in minutes; 0 uses the rule.
ALTER TABLE departments ADD COLUMN ordinary_cap INTEGER NOT NULL DEFAULT 0;
