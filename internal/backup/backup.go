// Package backup keeps a few automatic copies of the data in a folder next to it, so that a mistake can be undone
// by restoring one of them.
package backup

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// Seams that tests replace to make the folder misbehave.
var (
	removeFile = os.Remove
	infoOf     = func(e os.DirEntry) (os.FileInfo, error) { return e.Info() }
)

const (
	prefix = "ot-manager-"
	suffix = ".db"
	layout = "20060102-150405"
)

// Info describes one backup file.
type Info struct {
	Name string    `json:"name"`
	Size int64     `json:"size"`
	At   time.Time `json:"at"`
}

// Keep writes a snapshot of the data into dir and removes the oldest backups so that only `keep` remain. It returns
// the name of the file it wrote.
func Keep(ctx context.Context, dir string, snapshot func(context.Context) ([]byte, error), now time.Time, keep int) (string, error) {
	data, err := snapshot(ctx)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	name := prefix + now.Format(layout) + suffix
	if err := os.WriteFile(filepath.Join(dir, name), data, 0o600); err != nil {
		return "", err
	}
	all, err := List(dir)
	if err != nil {
		return name, err
	}
	for _, old := range all[min(keep, len(all)):] {
		if err := removeFile(filepath.Join(dir, old.Name)); err != nil {
			return name, err
		}
	}
	return name, nil
}

// List returns the backups in dir, newest first; a folder that does not exist has none.
func List(dir string) ([]Info, error) {
	entries, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return []Info{}, nil
	}
	if err != nil {
		return nil, err
	}
	out := []Info{}
	for _, e := range entries {
		name := e.Name()
		at, err := time.ParseInLocation(layout, strings.TrimSuffix(strings.TrimPrefix(name, prefix), suffix), time.Local)
		if e.IsDir() || !strings.HasPrefix(name, prefix) || !strings.HasSuffix(name, suffix) || err != nil {
			continue
		}
		info, err := infoOf(e)
		if err != nil {
			return nil, err
		}
		out = append(out, Info{Name: name, Size: info.Size(), At: at})
	}
	sort.Slice(out, func(a, b int) bool { return out[a].At.After(out[b].At) })
	return out, nil
}
