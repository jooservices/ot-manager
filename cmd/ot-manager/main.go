// Command ot-manager is the OT Manager application: it serves the user interface on this machine only
// and opens it in the default browser. All behaviour lives in internal/launcher; this file only connects
// it to the operating system, so it is kept out of the coverage gate.
package main

import (
	"context"
	"os"
	"os/exec"
	"runtime"

	"github.com/jooservices/ot-manager/internal/launcher"
	"github.com/jooservices/ot-manager/internal/web"
)

// version is set at build time with -ldflags "-X main.version=...".
var version = "dev"

func main() {
	os.Exit(launcher.Main(launcher.Env{
		Context: context.Background(), Args: os.Args[1:], Stdout: os.Stdout, Stderr: os.Stderr, GOOS: runtime.GOOS, GOARCH: runtime.GOARCH, Exe: os.Executable,
		Getenv: os.Getenv, Home: os.UserHomeDir, Version: version, Web: web.FS(),
		Start: func(name string, args ...string) error { return exec.Command(name, args...).Start() },
	}))
}
