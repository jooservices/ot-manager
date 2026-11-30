# OT Manager

[![CI](https://github.com/jooservices/ot-manager/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/jooservices/ot-manager/actions/workflows/ci.yml)
[![Release](https://github.com/jooservices/ot-manager/actions/workflows/release.yml/badge.svg)](https://github.com/jooservices/ot-manager/actions/workflows/release.yml)
[![Latest release](https://img.shields.io/github/v/release/jooservices/ot-manager?sort=semver)](https://github.com/jooservices/ot-manager/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/jooservices/ot-manager/total)](https://github.com/jooservices/ot-manager/releases)
[![License: MIT](https://img.shields.io/github/license/jooservices/ot-manager)](LICENSE)
![Go](https://img.shields.io/badge/Go-1.27-00ADD8?logo=go&logoColor=white)
![Node](https://img.shields.io/badge/Node-26_LTS-5FA04E?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)
![Coverage](https://img.shields.io/badge/coverage-100%25-brightgreen)

Overtime approval, attendance and overtime pay for one machine. Download one file for your system, start it, and it opens in your browser. No server, no login, no setup.

## Download and run

Get the package for your system from the [latest release](https://github.com/jooservices/ot-manager/releases/latest) and check it against `SHA256SUMS` if you like. Every release carries the same six packages and the checksum file.

| System | Package | Contains |
|---|---|---|
| Windows 10/11 (Intel/AMD) | `ot-manager_<version>_windows_amd64.zip` | the program, `README.md`, `LICENSE` |
| Windows (ARM) | `ot-manager_<version>_windows_arm64.zip` | the program, `README.md`, `LICENSE` |
| macOS (Apple Silicon: M1, M2, M3, M4) | `ot-manager_<version>_darwin_arm64.tar.gz` | the program, `README.md`, `LICENSE` |
| macOS (Intel) | `ot-manager_<version>_darwin_amd64.tar.gz` | the program, `README.md`, `LICENSE` |
| Linux (Intel/AMD) | `ot-manager_<version>_linux_amd64.tar.gz` | the program, `README.md`, `LICENSE` |
| Linux (ARM) | `ot-manager_<version>_linux_arm64.tar.gz` | the program, `README.md`, `LICENSE` |
| All | `SHA256SUMS` | the SHA-256 of each package |

**macOS.** The build is not signed by Apple, so macOS blocks a file that was downloaded in a browser. Unpack and start it from Terminal; the first command removes the block:

```sh
cd ~/Downloads
tar -xzf ot-manager_*_darwin_*.tar.gz
xattr -dr com.apple.quarantine ot-manager_*_darwin_*
./ot-manager_*_darwin_*/ot-manager
```

**Windows.** Unpack the zip and double-click `ot-manager.exe`. If SmartScreen warns, choose "More info" then "Run anyway".

**Linux.** `tar -xzf ot-manager_*_linux_*.tar.gz && ./ot-manager_*_linux_*/ot-manager`.

The program starts a local server on your machine only (`http://127.0.0.1:47831`, or a free port when that one is busy) and opens your default browser. Keep its window open while you work; choose "Thoát ứng dụng" on the "Dữ liệu" screen or press Ctrl+C to stop it. Starting it a second time just opens the browser on the running one.

To try it without your own files, open "Dữ liệu" in the sidebar and add the sample departments, people, OT file and attendance file one by one (or use the two Excel files in [`samples/`](samples) on the "Duyệt OT" and "Chấm công" screens). "Đặt lại dữ liệu" puts everything back to the start and asks for confirmation only when you changed something after adding the samples. All sample data is made up.

Your data is one SQLite file: `~/Library/Application Support/OT Manager` (macOS), `%AppData%\OT Manager` (Windows) or `~/.local/share/ot-manager` (Linux). Use "Sao lưu dữ liệu" and "Khôi phục từ file sao lưu" on the "Dữ liệu" screen to move it between machines. Options: `--port`, `--data-dir`, `--no-browser`, `--version`.

## Version and updates

The version in use is shown at the top of every screen, next to the theme button. When a newer release exists on GitHub a button "Cập nhật lên vX" appears: it asks first, downloads the package for your system, checks it against `SHA256SUMS`, replaces the program and starts the new version on the same address. Your data is a separate file in the data folder, so an update never touches it; the previous program is kept next to the new one as `ot-manager.old` until the next update. Builds that are not a release (`dev`, previews) are never offered an update.

## What it does

- Reads the approved overtime registrations and the attendance export (Excel: `.xls`, `.xlsx`, `.xlsm`, `.xlsb`).
- Checks every file before using it: a file with a missing column is refused; extra columns and a different column order are accepted (extra columns are ignored).
- Keeps people, departments (weekly rest days) and public holidays.
- Calculates overtime pay and the taxable overtime for each person and month, following the configured limits and coefficients.
- Exports the result to Excel.

## The rules in short

- A registration is paid only if it is approved, and only for the time the person was present inside the approved window.
- A day is ordinary, a rest day (by department) or a holiday; a holiday wins over a rest day.
- Coefficients (defaults): ordinary 1.5 (6h-22h), 2.1 (22h-24h after daytime overtime that day), 2 (22h-24h without it, and 0h-6h); rest day 2 / 2.7; holiday 3 / 3.9.
- Overtime over the daily cap (ordinary day: 4.75h, or the department's own cap, for example 4h for Bảo trì, set on the "Phòng ban" screen; rest day and holiday: 12h), the monthly cap (40h) or the yearly cap (200h), counted in time order, is taxable. One hour is taxed once, and an hour registered twice is paid once.
- An overtime marked "OT không chấm công" (optional column of the OT file) is not paid by itself: the part of it with no attendance waits for a manager's approval on the "Tính OT" screen. Approved, it joins the paid hours (caps and tax are worked out again in time order); until then it is only shown and is not in the Excel export. Every approval is logged.
- Money is rounded to the whole unit per registration, calendar day and band. A registration belongs to the month it starts in.

## Development

Requires Go 1.27.4 and Node 26 LTS.

```sh
make ci       # Go: vet, build, lint, no suppressions, 100% statement and branch coverage
make binary   # builds the interface (web/) and the application for this machine: ./ot-manager
cd web && npm run dev   # interface with hot reload; run the application next to it on port 47831
cd web && npm run cover # interface tests with 100% coverage
cd web && npm run e2e   # browser tests on the built binary (run make binary first)
```

`internal/` holds the Go packages: `overtime` (the calculation, no dependencies), `store` (SQLite), `fileimport` and `importer` (Excel files), `calculation` (the report), `directory` and `rules` (people, departments, holidays, rules), `export` (Excel output), `update` (finds and installs a newer release), `httpapi` and `launcher` (the local server). The interface in `web/` is built into `internal/web/dist` and embedded in the binary.

A release is made by pushing a tag: `git tag v0.1.0 && git push origin v0.1.0`. The Release workflow builds six binaries, runs each runner's own build with `--check` and publishes them with `SHA256SUMS`.

## License

MIT. See [LICENSE](LICENSE).
