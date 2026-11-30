-- name: ListDepartments :many
SELECT id, key, name, sat_off, sun_off, seq, ordinary_cap FROM departments ORDER BY id;

-- name: GetDepartment :one
SELECT id, key, name, sat_off, sun_off, seq, ordinary_cap FROM departments WHERE id = ?;

-- name: InsertDepartment :one
INSERT INTO departments (key, name, sat_off, sun_off, ordinary_cap) VALUES (?, ?, ?, ?, ?) RETURNING id;

-- name: UpdateDepartment :execrows
UPDATE departments SET name = ?, sat_off = ?, sun_off = ?, ordinary_cap = ? WHERE id = ?;

-- name: NextDepartmentSeq :one
UPDATE departments SET seq = seq + 1 WHERE id = ? RETURNING seq;

-- name: DeleteDepartment :execrows
DELETE FROM departments WHERE id = ?;

-- name: CountEmployeesInDepartment :one
SELECT COUNT(*) FROM employees WHERE dept_id = ?;

-- name: ListEmployees :many
SELECT id, code, name, dept_id, salary, hourly, old_codes FROM employees ORDER BY id;

-- name: GetEmployee :one
SELECT id, code, name, dept_id, salary, hourly, old_codes FROM employees WHERE id = ?;

-- name: InsertEmployee :one
INSERT INTO employees (code, name, dept_id, salary, hourly, old_codes) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;

-- name: UpdateEmployee :execrows
UPDATE employees SET code = ?, name = ?, dept_id = ?, salary = ?, hourly = ?, old_codes = ? WHERE id = ?;

-- name: DeleteEmployee :execrows
DELETE FROM employees WHERE id = ?;

-- name: ListHolidays :many
SELECT day, name, src FROM holidays ORDER BY day;

-- name: UpsertHoliday :exec
INSERT INTO holidays (day, name, src) VALUES (?, ?, ?)
ON CONFLICT (day) DO UPDATE SET name = excluded.name;

-- name: DeleteHoliday :execrows
DELETE FROM holidays WHERE day = ?;

-- name: GetSetting :one
SELECT value FROM settings WHERE key = ?;

-- name: PutSetting :exec
INSERT INTO settings (key, value) VALUES (?, ?)
ON CONFLICT (key) DO UPDATE SET value = excluded.value;

-- name: GetFile :one
SELECT kind, name, imported_at FROM files WHERE kind = ?;

-- name: PutFile :exec
INSERT INTO files (kind, name, imported_at) VALUES (?, ?, ?)
ON CONFLICT (kind) DO UPDATE SET name = excluded.name, imported_at = excluded.imported_at;

-- name: DeleteFile :exec
DELETE FROM files WHERE kind = ?;

-- name: InsertOtRow :exec
INSERT INTO ot_rows (month, data, batch_id) VALUES (?, ?, ?);

-- name: ListOtRows :many
SELECT id, month, data, conflict, batch_id FROM ot_rows ORDER BY id;

-- name: ListOtRowsByMonth :many
SELECT id, month, data, conflict, batch_id FROM ot_rows WHERE month = ? ORDER BY id;

-- name: DeleteOtRows :exec
DELETE FROM ot_rows;

-- name: InsertAttendanceRow :exec
INSERT INTO attendance_rows (month, data, batch_id) VALUES (?, ?, ?);

-- name: ListAttendanceRows :many
SELECT id, month, data, conflict, batch_id FROM attendance_rows ORDER BY id;

-- name: ListAttendanceRowsByMonth :many
SELECT id, month, data, conflict, batch_id FROM attendance_rows WHERE month = ? ORDER BY id;

-- name: DeleteAttendanceRows :exec
DELETE FROM attendance_rows;

-- name: ListMonths :many
SELECT month FROM ot_rows UNION SELECT month FROM attendance_rows ORDER BY month;

-- name: CountOtRows :one
SELECT COUNT(*) FROM ot_rows;

-- name: CountAttendanceRows :one
SELECT COUNT(*) FROM attendance_rows;

-- name: InsertLog :exec
INSERT INTO activity_log (at, action, entity, subject, summary, detail) VALUES (?, ?, ?, ?, ?, ?);

-- name: ListLog :many
SELECT id, at, action, entity, subject, summary, detail FROM activity_log ORDER BY id DESC LIMIT ?;

-- name: CountLog :one
SELECT COUNT(*) FROM activity_log;

-- name: GetOtRow :one
SELECT id, month, data, conflict, batch_id FROM ot_rows WHERE id = ?;

-- name: SetOtConflict :execrows
UPDATE ot_rows SET conflict = ? WHERE id = ?;

-- name: ClearOtConflicts :exec
UPDATE ot_rows SET conflict = '' WHERE conflict <> '';

-- name: UpdateOtRow :execrows
UPDATE ot_rows SET month = ?, data = ?, conflict = '' WHERE id = ?;

-- name: GetAttendanceRow :one
SELECT id, month, data, conflict, batch_id FROM attendance_rows WHERE id = ?;

-- name: SetAttendanceConflict :execrows
UPDATE attendance_rows SET conflict = ? WHERE id = ?;

-- name: ClearAttendanceConflicts :exec
UPDATE attendance_rows SET conflict = '' WHERE conflict <> '';

-- name: UpdateAttendanceRow :execrows
UPDATE attendance_rows SET month = ?, data = ?, conflict = '' WHERE id = ?;

-- name: InsertBatch :one
INSERT INTO import_batches (kind, name, at) VALUES (?, ?, ?) RETURNING id;

-- name: DeleteBatches :exec
DELETE FROM import_batches WHERE kind = ?;

-- name: DeleteBatchRecord :exec
DELETE FROM import_batches WHERE id = ?;

-- name: ListOtBatches :many
SELECT b.id, b.name, b.at, COUNT(r.id) AS row_count FROM import_batches b JOIN ot_rows r ON r.batch_id = b.id WHERE b.kind = 'ot' GROUP BY b.id ORDER BY b.id;

-- name: ListAttendanceBatches :many
SELECT b.id, b.name, b.at, COUNT(r.id) AS row_count FROM import_batches b JOIN attendance_rows r ON r.batch_id = b.id WHERE b.kind = 'bcc' GROUP BY b.id ORDER BY b.id;

-- name: DeleteOtRowByID :execrows
DELETE FROM ot_rows WHERE id = ?;

-- name: DeleteAttendanceRowByID :execrows
DELETE FROM attendance_rows WHERE id = ?;

-- name: DeleteOtRowsOfBatch :execrows
DELETE FROM ot_rows WHERE batch_id = ?;

-- name: DeleteAttendanceRowsOfBatch :execrows
DELETE FROM attendance_rows WHERE batch_id = ?;

-- name: ForgetOtFileIfEmpty :exec
DELETE FROM files WHERE kind = 'ot' AND NOT EXISTS (SELECT 1 FROM ot_rows);

-- name: ForgetOtBatchesIfEmpty :exec
DELETE FROM import_batches WHERE kind = 'ot' AND NOT EXISTS (SELECT 1 FROM ot_rows);

-- name: ForgetAttendanceFileIfEmpty :exec
DELETE FROM files WHERE kind = 'bcc' AND NOT EXISTS (SELECT 1 FROM attendance_rows);

-- name: ForgetAttendanceBatchesIfEmpty :exec
DELETE FROM import_batches WHERE kind = 'bcc' AND NOT EXISTS (SELECT 1 FROM attendance_rows);

-- name: GetHash :one
SELECT name, at FROM import_hashes WHERE kind = ? AND hash = ?;

-- name: InsertHash :exec
INSERT OR IGNORE INTO import_hashes (kind, hash, name, at, batch_id) VALUES (?, ?, ?, ?, ?);

-- name: DeleteHashesOfBatch :exec
DELETE FROM import_hashes WHERE batch_id = ?;

-- name: DeleteHashesOfKind :exec
DELETE FROM import_hashes WHERE kind = ?;

-- name: ForgetOtHashesIfEmpty :exec
DELETE FROM import_hashes WHERE kind = 'ot' AND NOT EXISTS (SELECT 1 FROM ot_rows);

-- name: ForgetAttendanceHashesIfEmpty :exec
DELETE FROM import_hashes WHERE kind = 'bcc' AND NOT EXISTS (SELECT 1 FROM attendance_rows);

-- name: ListOtMonths :many
SELECT DISTINCT month FROM ot_rows ORDER BY month;

-- name: ListAttendanceMonths :many
SELECT DISTINCT month FROM attendance_rows ORDER BY month;

-- name: ListApprovals :many
SELECT row_id, span, at FROM ot_approvals ORDER BY row_id;

-- name: PutApproval :exec
INSERT INTO ot_approvals (row_id, span, at) VALUES (?, ?, ?)
ON CONFLICT (row_id) DO UPDATE SET span = excluded.span, at = excluded.at;

-- name: DeleteApproval :exec
DELETE FROM ot_approvals WHERE row_id = ?;

-- name: ListQuiz :many
SELECT id, text, options, answer FROM quiz_questions ORDER BY id;
