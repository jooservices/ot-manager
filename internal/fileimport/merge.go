package fileimport

import (
	"encoding/json"
	"fmt"

	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/textfold"
)

// Keys gives each row of a file its identity: who it is about and which day, plus its running number among the
// rows of the same person and day (a person can be registered twice on one day). Two rows with the same key are
// taken to be the same row, the one stored earlier and the one in a later file.
func Keys(kind store.Kind, rows [][]any) []string {
	seen := map[string]int{}
	out := make([]string, len(rows))
	for i, r := range rows {
		base := text(cell(r, AttCode)) + "|" + text(cell(r, AttDate))
		if kind == store.KindOvertime {
			base = textfold.Fold(text(cell(r, OTName))) + "|" + text(cell(r, OTDate))
		}
		seen[base]++
		out[i] = fmt.Sprintf("%s|%d", base, seen[base])
	}
	return out
}

// Merged is what importing a file into the rows already stored comes to.
type Merged struct {
	// Add are the rows whose key is new.
	Add []store.Row
	// Conflicts maps the id of a stored row to the cells the file offered for it, when they differ from the stored ones.
	Conflicts map[int64]string
	// Same counts the rows of the file that are already stored exactly as they are.
	Same int
}

func decode(rows []store.Row) ([][]any, error) {
	out := make([][]any, len(rows))
	for i, r := range rows {
		if err := json.Unmarshal([]byte(r.Data), &out[i]); err != nil {
			return nil, fmt.Errorf("decode stored row %d: %w", r.ID, err)
		}
	}
	return out, nil
}

// Merge compares the rows of a file (their cells, and the same rows as the store keeps them) with the stored rows.
// A stored row is never changed by a file.
func Merge(kind store.Kind, stored []store.Row, cells [][]any, incoming []store.Row) (Merged, error) {
	known, err := decode(stored)
	if err != nil {
		return Merged{}, err
	}
	byKey := make(map[string]store.Row, len(stored))
	for i, k := range Keys(kind, known) {
		byKey[k] = stored[i]
	}
	out := Merged{Conflicts: map[int64]string{}}
	for i, k := range Keys(kind, cells) {
		switch old, ok := byKey[k]; {
		case !ok:
			out.Add = append(out.Add, incoming[i])
		case old.Data == incoming[i].Data:
			out.Same++
		default:
			out.Conflicts[old.ID] = incoming[i].Data
		}
	}
	return out, nil
}
