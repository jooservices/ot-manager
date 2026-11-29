# OT Manager: AI developer guidance

Apply the Workspaces root `AGENTS.md` first. This file adds the project rules.

## What this is
A single-user desktop-style web app shipped as one downloadable file per platform (Windows, macOS, Linux). Go backend with pure-Go SQLite, React and MUI interface embedded in the binary, opened in the default browser. No login and no server for the end user.

## Rules
- Stack (latest LTS or stable): Go 1.27, `modernc.org/sqlite`, `excelize` for writing Excel, React, MUI, Vite, TypeScript, Vitest, Playwright. Excel files are read in the browser with SheetJS from `cdn.sheetjs.com` (the npm package is outdated) and validated again by the server.
- Follow `standards/engineering-principles.md` of Workspaces: SOLID, KISS, YAGNI, DRY; cyclomatic complexity at most 10; no duplication; no unused code; no suppression comments; 100% line and branch coverage; every test passing. `make ci` runs the gates.
- Business rules live in `internal/overtime` and depend on nothing else. Adapters (SQLite, HTTP, files) depend on the rules, never the reverse.
- Supported Excel input: `.xls`, `.xlsx`, `.xlsm`, `.xlsb`. No LibreOffice and no CSV.
- The approved interface is the mock of the owner's decision (Artifact, version 9); the real interface reproduces its behavior and measurements.
- Git author and committer: `Viet Vu <jooservices@gmail.com>`. Commit messages carry no AI trace. Remote: `git@github.com:jooservices/ot-manager.git`; the working branch is `develop`.
- Code, comments, commit messages and documentation are English.
