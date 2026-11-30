# Changelog

All notable changes to OT Manager are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the versions follow [Semantic Versioning](https://semver.org/).

## [0.3.0] - 2026-11-30

### Added
- Overtime marked "OT không chấm công" is no longer paid on its own: the part of the registration that has no attendance waits for approval. It is shown under its registration (or with a box on the registration itself when none of it was clocked); ticking the box adds it to what is paid, with the usual caps and tax, and unticking takes it out. Every approval and withdrawal is written to the activity log. The Excel export carries only what is approved.
- A question asked about every 15 minutes (a random 12 to 18) while the application is open; the application is used again only after the right answer. Each question is shown with three choices, the right one and two drawn from a pool of wrong ones. The questions and their answers are kept in the database, and the question can be switched off from a faint setting on the "Dữ liệu" screen.
- Time and date-time boxes with a picker and validation (25:00 is refused), keyboard shortcuts (Alt+1…9, /, Alt+T, ?, Ctrl/⌘+Enter), tables in dialogs with consistent spacing, and a printed pay sheet with 16 mm margins.

## [0.2.0] - 2026-11-30

The first version with updates from GitHub: a 0.1.0 installation can update itself to this one without losing its data.

### Added
- Import of approved overtime registrations and attendance exports (`.xls`, `.xlsx`, `.xlsm`, `.xlsb`), validated in the browser and again by the server; imports are cumulative, fingerprinted by file hash (the same file is not imported twice), grouped in batches that can be undone or deleted, and conflicts between files are marked for the user to resolve.
- Overtime pay and taxable overtime per person, per department and across months, with daily, monthly and yearly caps counted in time order, rest days by department and public holidays; every figure opens its explanation; rows that need attention are highlighted and can be filtered; Excel export follows the filters in use.
- People, departments (weekly rest days and keys), public holidays (with links to their legal source), configurable overtime rules, and Excel templates for the three import screens.
- Activity log of every change, backup and restore of the data (older backups are migrated), automatic backups kept next to the data, sample data and reset.
- Version shown at the top of every screen and one-click update from GitHub releases: the package for the system is downloaded, checked against `SHA256SUMS`, replaced and restarted without touching the data.
- Daily overtime cap of ordinary days per department (default 4.75 h, Bảo trì 4 h), an hour registered twice is paid once, and the optional "OT không chấm công" column pays the registered hours without attendance.
- Files with extra columns or a different column order are accepted; only a missing column is refused.
- Dark and light themes, a layout that adapts from phones to 4K screens, and a start prompt that must be confirmed before the application is used.
- Packages for Windows, macOS and Linux (Intel/AMD and ARM) with `SHA256SUMS`.

### Fixed
- The top bar of the page no longer grows with the height of the window on narrow screens.
- The header checkbox of every table lines up with the checkboxes of its rows.
- The reset confirmation shows a refresh icon instead of a bin.

## [0.1.0] - 2026-11-29

First release: the interface, the calculation and the packages for Windows, macOS and Linux.

[0.3.0]: https://github.com/jooservices/ot-manager/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/jooservices/ot-manager/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/jooservices/ot-manager/releases/tag/v0.1.0
