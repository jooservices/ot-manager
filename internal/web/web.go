// Package web embeds the built user interface. The release build runs the UI build into dist before
// compiling; a source checkout holds only a placeholder, so tests and tools compile without Node.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var assets embed.FS

// FS returns the built site: index.html and its assets at the root.
func FS() fs.FS {
	site, _ := fs.Sub(assets, "dist") // "dist" is a valid path, so this never fails
	return site
}
