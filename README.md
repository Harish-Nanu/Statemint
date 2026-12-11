# Statemint

A personal expense tracker for **Windows and Android** that imports bank
statements in bulk and syncs through **your own Google Drive**. There is no
third-party server.

|                    |                                                                           |
| ------------------ | ------------------------------------------------------------------------- |
| Display name       | Statemint                                                                 |
| Android package ID | `io.github.harishnanu.expenses` (permanent once published on Google Play) |
| Status             | Early development                                                         |

## Features (planned)

- Expense, income and transfer records across multiple accounts, with custom
  categories (name, icon, color)
- Month view with records grouped by day and income/expense/balance totals
- Monthly budgets per category with progress against the limit
- Charts: income/expense by category, cash flow, per-account contribution
- **Bank statement import** from CSV and Excel: column mapping, saved bank
  profiles, keyword rules for auto-categorizing, duplicate detection, and undo
- Works offline; syncs to a hidden app folder in your Google Drive
  (`drive.appdata` scope) when online
- Backup/restore to a file, and export to CSV or Excel

## Stack

- Preact + `@preact/signals`, TypeScript, Vite
- IndexedDB (Dexie) for local storage
- Packaged as a Windows app with [Tauri 2](https://tauri.app) and as an
  Android app with [Capacitor](https://capacitorjs.com)
- Vitest for tests; GitHub Actions builds the Windows installer and the
  Android APK

## Development

Requires Node 24 (`nvm use` reads `.nvmrc`).

```sh
npm install
npm run dev        # http://localhost:5173, also reachable from a phone on the same Wi-Fi
npm run lint       # ESLint + Prettier
npm test           # Vitest
npm run build      # type-check and production build into dist/
```

GitHub Actions builds the Windows installers (MSI and setup `.exe`) and the
Android APK on every push to `main` and `develop`. Download them from the run's
**Artifacts**. Pushing a `v*` tag creates a draft GitHub Release with the same
files.

## Privacy

Your financial data stays on your devices and in your own Google Drive.
The app does not send it anywhere else.

## License

[MIT](LICENSE)
