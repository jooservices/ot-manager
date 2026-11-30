package journal

import (
	"context"
	"fmt"

	"github.com/jooservices/ot-manager/internal/quiz"
	"github.com/jooservices/ot-manager/internal/store"
)

// PutSetting stores a setting; a change of the OT rules is logged, the bookkeeping settings are not.
func (s Store) PutSetting(ctx context.Context, key, value string) error {
	before, _, _ := s.Setting(ctx, key)
	if err := s.Store.PutSetting(ctx, key, value); err != nil {
		return err
	}
	switch key {
	case rulesKey:
		return s.Note(ctx, Update, Rules, "Quy tắc OT", "Đổi quy tắc OT.", before, value)
	case quiz.Key:
		return s.Note(ctx, Update, Data, "Câu hỏi định kỳ", "Đổi câu hỏi định kỳ: "+map[string]string{"on": "bật", "off": "tắt"}[value]+".", before, value)
	}
	return nil
}

// ReplaceFile stores a file in place of the previous one of its kind and logs the import.
func (s Store) ReplaceFile(ctx context.Context, k store.Kind, name string, rows []store.Row) error {
	if err := s.Store.ReplaceFile(ctx, k, name, rows); err != nil {
		return err
	}
	return s.Note(ctx, Import, string(k), name, fmt.Sprintf("Nhập file %s “%s”, thay toàn bộ: %d dòng.", kindName(k), name, len(rows)), nil, nil)
}

// AddRows adds the rows of an imported file and logs the import.
func (s Store) AddRows(ctx context.Context, k store.Kind, name, hash string, rows []store.Row, conflicts map[int64]string) error {
	if err := s.Store.AddRows(ctx, k, name, hash, rows, conflicts); err != nil {
		return err
	}
	summary := fmt.Sprintf("Nhập file %s “%s”: %d dòng mới", kindName(k), name, len(rows))
	if len(conflicts) > 0 {
		summary += fmt.Sprintf(", %d dòng khác dữ liệu đã có (giữ nguyên, đã đánh dấu)", len(conflicts))
	}
	if len(rows) == 0 && len(conflicts) == 0 {
		summary = fmt.Sprintf("Nhập file %s “%s”: mọi dòng đã có, không thêm dòng nào", kindName(k), name)
	}
	return s.Note(ctx, Import, string(k), name, summary+".", nil, nil)
}

// UpdateRow replaces a stored row (edited, or taken from a later file) and logs it.
func (s Store) UpdateRow(ctx context.Context, k store.Kind, r store.Row) error {
	before, _ := s.Row(ctx, k, r.ID)
	if err := s.Store.UpdateRow(ctx, k, r); err != nil {
		return err
	}
	return s.Note(ctx, Update, string(k), fmt.Sprintf("dòng %d", r.ID), fmt.Sprintf("Sửa dòng %d của %s.", r.ID, kindName(k)), before.Data, r.Data)
}

// ClearConflict keeps a stored row as it is and logs the decision.
func (s Store) ClearConflict(ctx context.Context, k store.Kind, id int64) error {
	if err := s.Store.ClearConflict(ctx, k, id); err != nil {
		return err
	}
	return s.Note(ctx, Update, string(k), fmt.Sprintf("dòng %d", id), fmt.Sprintf("Giữ nguyên dòng %d của %s, bỏ dòng trong file.", id, kindName(k)), nil, nil)
}

// DeleteRows removes the rows with the given ids and logs how many.
func (s Store) DeleteRows(ctx context.Context, k store.Kind, ids []int64) (int, error) {
	n, err := s.Store.DeleteRows(ctx, k, ids)
	if err != nil {
		return n, err
	}
	return n, s.Note(ctx, Delete, string(k), kindName(k), fmt.Sprintf("Xóa %d dòng đã chọn của %s.", n, kindName(k)), nil, nil)
}

// DeleteBatch removes the rows an import added and logs it by the name of the file.
func (s Store) DeleteBatch(ctx context.Context, k store.Kind, id int64) (int, error) {
	name := ""
	batches, _ := s.Batches(ctx, k)
	for _, b := range batches {
		if b.ID == id {
			name = b.Name
		}
	}
	n, err := s.Store.DeleteBatch(ctx, k, id)
	if err != nil {
		return n, err
	}
	return n, s.Note(ctx, Delete, string(k), name, fmt.Sprintf("Xóa lần nhập file “%s” khỏi %s: %d dòng.", name, kindName(k), n), nil, nil)
}

// DeleteFile removes the file of a kind and logs it.
func (s Store) DeleteFile(ctx context.Context, k store.Kind) error {
	before, _ := s.FileInfo(ctx, k)
	if err := s.Store.DeleteFile(ctx, k); err != nil {
		return err
	}
	return s.Note(ctx, Delete, string(k), before.Name, fmt.Sprintf("Xóa file %s “%s”.", kindName(k), before.Name), nil, nil)
}

// partNames is how the parts of the sample data are called in the messages.
var partNames = map[string]string{"departments": "Phòng ban", "employees": "Nhân sự", "ot": "Duyệt OT", "bcc": "Chấm công"}

// Seeded wraps a function that adds a part of the sample data so that each part added is logged as one entry.
func (s Store) Seeded(seed func(ctx context.Context, part string) error) func(ctx context.Context, part string) error {
	return func(ctx context.Context, part string) error {
		if err := seed(ctx, part); err != nil {
			return err
		}
		return s.Note(ctx, Seed, Data, part, "Nạp dữ liệu mẫu: "+partNames[part]+".", nil, nil)
	}
}

// Reset puts the data back to the factory state and logs it; the log itself is kept.
func (s Store) Reset(ctx context.Context) error {
	if err := s.Store.Reset(ctx); err != nil {
		return err
	}
	return s.Note(ctx, Reset, Data, "Dữ liệu", "Đặt lại dữ liệu về ban đầu.", nil, nil)
}

// Backup copies the database and logs it.
func (s Store) Backup(ctx context.Context) ([]byte, error) {
	data, err := s.Store.Backup(ctx)
	if err != nil {
		return nil, err
	}
	return data, s.Note(ctx, Backup, Data, "Dữ liệu", "Sao lưu dữ liệu.", nil, nil)
}

// Restore replaces the data with a backup and logs it.
func (s Store) Restore(ctx context.Context, data []byte) error {
	if err := s.Store.Restore(ctx, data); err != nil {
		return err
	}
	return s.Note(ctx, Restore, Data, "Dữ liệu", "Khôi phục dữ liệu từ bản sao lưu.", nil, nil)
}

// Approve records the approval of the part without attendance of a registration and logs it.
func (s Store) Approve(ctx context.Context, a store.Approval, text string) error {
	if err := s.PutApproval(ctx, a); err != nil {
		return err
	}
	return s.Note(ctx, Approve, Approval, fmt.Sprint(a.RowID), text, nil, a)
}

// Withdraw takes the approval of a registration back and logs it.
func (s Store) Withdraw(ctx context.Context, rowID int64, text string) error {
	if err := s.DeleteApproval(ctx, rowID); err != nil {
		return err
	}
	return s.Note(ctx, Withdraw, Approval, fmt.Sprint(rowID), text, nil, nil)
}
