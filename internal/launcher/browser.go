package launcher

// openCommand is the program and arguments that open url in the default browser on a system.
func openCommand(goos, url string) (string, []string) {
	switch goos {
	case "darwin":
		return "open", []string{url}
	case "windows":
		return "rundll32", []string{"url.dll,FileProtocolHandler", url}
	}
	return "xdg-open", []string{url}
}

// Runner starts a program without waiting for it.
type Runner func(name string, args ...string) error

// OpenBrowser opens url in the default browser of the system named by goos.
func OpenBrowser(goos, url string, run Runner) error {
	name, args := openCommand(goos, url)
	return run(name, args...)
}
