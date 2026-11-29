// Package launcher starts the application: it finds the data folder, opens the store, serves the API on this
// machine only and opens the browser.
package launcher

import (
	"errors"
	"path/filepath"
)

// appName is the folder name under the user's application data.
const appName = "OT Manager"

// ErrNoHome is returned when the user's folders cannot be found.
var ErrNoHome = errors.New("cannot find the user's home folder")

// DataDir is where the database lives, by the conventions of each system: %AppData% on Windows,
// Application Support on macOS and the XDG data folder elsewhere.
func DataDir(goos string, getenv func(string) string, home func() (string, error)) (string, error) {
	switch goos {
	case "windows":
		if dir := getenv("AppData"); dir != "" {
			return filepath.Join(dir, appName), nil
		}
	case "linux":
		if dir := getenv("XDG_DATA_HOME"); dir != "" {
			return filepath.Join(dir, "ot-manager"), nil
		}
	}
	h, err := home()
	if err != nil || h == "" {
		return "", ErrNoHome
	}
	if goos == "darwin" {
		return filepath.Join(h, "Library", "Application Support", appName), nil
	}
	if goos == "windows" {
		return filepath.Join(h, "AppData", "Roaming", appName), nil
	}
	return filepath.Join(h, ".local", "share", "ot-manager"), nil
}
