# OT Manager

Overtime approval, attendance and overtime pay for one machine. Download one file for your system, start it, and it opens in your browser. No server, no login, no setup.

## Download and run

Get the file for your system from the [latest release](https://github.com/jooservices/ot-manager/releases/latest) and check it against `SHA256SUMS` if you like.

| System | File |
|---|---|
| Windows (Intel/AMD) | `ot-manager_<version>_windows_amd64.zip` |
| Windows (ARM) | `ot-manager_<version>_windows_arm64.zip` |
| macOS (Apple Silicon: M1, M2, M3, M4) | `ot-manager_<version>_darwin_arm64.tar.gz` |
| macOS (Intel) | `ot-manager_<version>_darwin_amd64.tar.gz` |
| Linux (Intel/AMD) | `ot-manager_<version>_linux_amd64.tar.gz` |
| Linux (ARM) | `ot-manager_<version>_linux_arm64.tar.gz` |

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

## What it does

- Reads the approved overtime registrations and the attendance export (Excel: `.xls`, `.xlsx`, `.xlsm`, `.xlsb`).
- Checks every file before using it and rejects files with missing, extra or misordered columns.
- Keeps people, departments (weekly rest days) and public holidays.
- Calculates overtime pay and the taxable overtime for each person and month, following the configured limits and coefficients.
- Exports the result to Excel.

## The rules in short

- A registration is paid only if it is approved, and only for the time the person was present inside the approved window.
- A day is ordinary, a rest day (by department) or a holiday; a holiday wins over a rest day.
- Coefficients (defaults): ordinary 1.5 (6h-22h), 2.1 (22h-24h after daytime overtime that day), 2 (22h-24h without it, and 0h-6h); rest day 2 / 2.7; holiday 3 / 3.9.
- Overtime over the daily cap (4h ordinary, 12h rest day and holiday), the monthly cap (40h) or the yearly cap (200h), counted in time order, is taxable. One hour is taxed once.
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

`internal/` holds the Go packages: `overtime` (the calculation, no dependencies), `store` (SQLite), `fileimport` and `importer` (Excel files), `calculation` (the report), `directory` and `rules` (people, departments, holidays, rules), `export` (Excel output), `httpapi` and `launcher` (the local server). The interface in `web/` is built into `internal/web/dist` and embedded in the binary.

A release is made by pushing a tag: `git tag v0.1.0 && git push origin v0.1.0`. The Release workflow builds six binaries, runs each runner's own build with `--check` and publishes them with `SHA256SUMS`.

## License

MIT. See [LICENSE](LICENSE).
