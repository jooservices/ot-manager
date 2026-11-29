# OT Manager

Overtime approval, attendance and overtime pay for one machine. Download one file for your system, start it, and it opens in your browser. No server, no login, no setup.

Status: under construction. The overtime calculation engine (`internal/overtime`) is done and verified; the data store, file import, user interface and release builds are next.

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

Requires Go 1.27.4. Node 26 LTS is needed from the user-interface phase on.

```sh
make ci   # vet, build, lint, no suppressions, 100% statement and branch coverage
```

## License

MIT. See [LICENSE](LICENSE).
