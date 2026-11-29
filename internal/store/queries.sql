-- name: ListDepartments :many
SELECT id, key, name, sat_off, sun_off, seq FROM departments ORDER BY id;

-- name: GetDepartment :one
SELECT id, key, name, sat_off, sun_off, seq FROM departments WHERE id = ?;

-- name: InsertDepartment :one
INSERT INTO departments (key, name, sat_off, sun_off) VALUES (?, ?, ?, ?) RETURNING id;

-- name: UpdateDepartment :execrows
UPDATE departments SET name = ?, sat_off = ?, sun_off = ? WHERE id = ?;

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
INSERT INTO ot_rows (month, data) VALUES (?, ?);

-- name: ListOtRows :many
SELECT id, month, data, conflict FROM ot_rows ORDER BY id;

-- name: ListOtRowsByMonth :many
SELECT id, month, data, conflict FROM ot_rows WHERE month = ? ORDER BY id;

-- name: DeleteOtRows :exec
DELETE FROM ot_rows;

-- name: InsertAttendanceRow :exec
INSERT INTO attendance_rows (month, data) VALUES (?, ?);

-- name: ListAttendanceRows :many
SELECT id, month, data, conflict FROM attendance_rows ORDER BY id;

-- name: ListAttendanceRowsByMonth :many
SELECT id, month, data, conflict FROM attendance_rows WHERE month = ? ORDER BY id;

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
SELECT id, month, data, conflict FROM ot_rows WHERE id = ?;

-- name: SetOtConflict :execrows
UPDATE ot_rows SET conflict = ? WHERE id = ?;

-- name: ClearOtConflicts :exec
UPDATE ot_rows SET conflict = '' WHERE conflict <> '';

-- name: UpdateOtRow :execrows
UPDATE ot_rows SET month = ?, data = ?, conflict = '' WHERE id = ?;

-- name: GetAttendanceRow :one
SELECT id, month, data, conflict FROM attendance_rows WHERE id = ?;

-- name: SetAttendanceConflict :execrows
UPDATE attendance_rows SET conflict = ? WHERE id = ?;

-- name: ClearAttendanceConflicts :exec
UPDATE attendance_rows SET conflict = '' WHERE conflict <> '';

-- name: UpdateAttendanceRow :execrows
UPDATE attendance_rows SET month = ?, data = ?, conflict = '' WHERE id = ?;
