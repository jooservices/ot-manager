// Starts the built application on a throwaway data folder for the end-to-end tests.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = process.argv[2];
const exe = process.platform === "win32" ? "ot-manager.exe" : "ot-manager";
const dir = mkdtempSync(join(tmpdir(), "ot-manager-e2e-"));
const child = spawn(join("..", exe), ["--no-browser", "--port", port, "--data-dir", dir], { stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGTERM", () => child.kill());
process.on("SIGINT", () => child.kill());
