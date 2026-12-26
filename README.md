# 💰 Kaasu Premium Expense Tracker

A private, offline-first expense tracker. Track income and spending, set monthly budgets, and see where your money goes. All data stays on your device (IndexedDB), with no accounts and no cloud.

[🚀 Live Demo (GitHub Pages)](https://ajaykreigns.github.io/Kaasu-2.O-Premium-Expenses-Tracker/) · [🚀 Live Demo (Netlify)](https://kaasu-premium-expense-tracker.netlify.app/)

![Dashboard](screenshots/dashboard.png)

## ✨ Features

- **Bank statement import (PDF):** **Transactions > More actions > Import bank statement** reads a savings or current account statement on your device (it is never uploaded), asks for the PDF password if there is one, and checks every row against the statement's running balance and its own totals. Rows that don't add up are flagged, rows already imported are skipped, and nothing is saved until you press Import. Built and tested for the HDFC layout; other banks open with a warning. Credit card statements and scanned PDFs aren't supported yet. Run `npm run test:statement` for the parser tests.
- **Automatic capture:** a **Quick add** box in the sidebar turns "coffee 150 yesterday hdfc" into an entry in one step (with Undo and Edit), and categories are picked from your own history and a built-in merchant list. On Android, install the app and use **Share** on a bank SMS to send it to Kaasu. Optionally turn on **Settings > This device > Watch the clipboard** to be offered a one-tap add when you copy a bank message.
- **Transactions:** income, expenses and **transfers**, with notes, tags, receipt photos, foreign-currency entries, search (description, tag, note, amount), filters, bulk edit/delete, **Undo after delete**, and recurring entries (daily / weekly / monthly) added automatically when due. A "Fill from a bank SMS" helper reads the amount, direction and merchant from a pasted message (on your device only).
- **Accounts:** cash, bank, savings, credit card, investment and loan accounts with live balances, transfers between them, and a net worth chart.
- **Custom categories:** add, rename (updates every transaction), pick an icon and colour.
- **Budgets:** monthly limit per category, "safe to spend per day", and optional envelope rollover.
- **Goals:** savings targets with progress, add/withdraw, and the monthly amount needed to hit a date.
- **Bills:** due dates, repeats, overdue/due-soon status, "Mark paid" (logs the expense and moves the due date) and reminder notifications.
- **Insights and reports:** month-on-month pace, projected month-end spend, fastest-growing category, savings rate, subscription detection, 6-month income vs expense and more.
- **Multi-currency:** pick a base currency; log single transactions in another currency with an exchange rate.
- **Privacy and safety:** optional PIN app lock with auto-lock, AES-256 encrypted backups, full backup/restore (JSON), and automatic backup to a folder (Chrome/Edge) that Drive, OneDrive, Dropbox or iCloud can sync across devices.
- **Installable:** works as a PWA (offline after the first visit, install from the browser menu or Settings).
- **Look and feel:** built with the [Astryx](https://github.com/meta/astryx) design system. Light and dark mode, five palettes, fully responsive down to phones.
- **Keyboard:** press `A` anywhere to add a transaction.

## 🛠️ Tech stack

| Area | Choice |
| --- | --- |
| UI | React 19 + TypeScript, [Astryx](https://www.npmjs.com/package/@astryxdesign/core) components and themes |
| Charts | Recharts, colored with Astryx data tokens (follows theme and light/dark) |
| Storage | IndexedDB (`KaasuDB`) in the browser, no backend |
| Export | jsPDF + autotable (PDF), SheetJS (CSV/XLSX) |
| Build | Vite |
| Desktop / mobile | Electron (Windows installer), Capacitor (Android) |

## 🚀 Getting started

```bash
npm install
npm run dev          # start the dev server
npm run build:web    # type-check + production build into dist/
npm run preview      # serve the production build locally
npm start            # build and open in Electron
npm run build        # build the Windows installer
```

Requires Node 22+.

## 🗂️ Project layout

```
src/
  App.tsx              app shell, theme/palette, routing, global dialogs
  pages/               Dashboard, Transactions, Accounts, Budgets, Goals, Bills, Reports, Settings
  components/          dialogs, KPI card, range filter, transaction table/list
  charts/              Recharts charts wired to Astryx data colors
  lib/                 dates, money formatting, stats, IndexedDB, CSV/PDF, recurring rules
  state/               data store and UI actions
legacy/                the previous vanilla-JS version, kept for reference
```

## 🛡️ Privacy

Kaasu sends no data anywhere. It never reads SMS on its own; the SMS helper, Quick add, Share and the optional clipboard watch only parse text you paste, share or copy. Everything is stored locally in your browser. Use **Settings > Backup** (optionally encrypted) or the automatic folder backup to keep copies. The PIN lock keeps people at your keyboard out, but it does not encrypt data stored in the browser.

Not built: shared/family wallets, live bank connections and true cloud accounts all need a server, which would break the local-only promise.

## 🤝 Contributing

Issues and pull requests are welcome.

## 📄 License

MIT. See [LICENSE](LICENSE).
