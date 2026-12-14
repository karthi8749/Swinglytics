# Swinglytics

A swing trading journal, live NSE/BSE CMP tracker, and partner capital analytics dashboard built as an offline-capable Progressive Web App (PWA).

**Live App:** [https://karthi8749.github.io/Swinglytics/](https://karthi8749.github.io/Swinglytics/)

---

## Features

- **Live NSE/BSE CMP**: Fetch current market prices for open positions to track live unrealized P&L.
- **Open & Square Off Lifecycle**: Log `OPEN` or `CLOSED` trades, 1-click Square Off (Quick Close) with exit price/date, and Reopen closed trades when needed.
- **Risk, Target, R:R & Position Sizer**: Set Stop Loss and Target prices, view direction-aware Risk-to-Reward ratios, and size positions based on capital and risk percentage.
- **Strategy & Psychology Tags**: Tag trades with custom strategies (via Strategy Manager) and mistake/psychology tags, then filter and search across them.
- **Daily P&L Calendar**: Monthly calendar view showing daily realized P&L, trade counts, and click-to-inspect day trade breakdowns.
- **Light / Dark Mode & Cards / Table Views**: Switch between Light and Dark themes and toggle between responsive Card and sortable Table views with search, strategy, and partner filters.
- **Zerodha CSV Import & Charges**: Import Zerodha Tradebook `.csv` exports (matching buys to sells) and calculate Zerodha delivery/equity charges automatically.
- **STCG Tax & Partner Capital Splitting**: Configurable Short-Term Capital Gains (STCG) tax rate with optional FY Net loss-offsetting, plus per-trade partner capital split tracking.
- **Firebase Cloud Sync (Optional)**: Sync your journal across devices using your own Firebase Realtime Database URL.
- **PWA & Local Backup**: Installable on desktop and mobile (`manifest.json` + `sw.js`), with 1-click `.json` full backup export/restore and `.csv` trade export.

---

## Deployment (GitHub Pages)

Upload all of the following files to the root of your repository (e.g. `Swinglytics`):

- `index.html`
- `app.js`
- `sw.js`
- `manifest.json`
- `logo.svg`
- `app-icon-192.png`
- `app-icon-512.png`
- `README.md`

Then enable **Settings -> Pages -> Deploy from a branch** (`main` / `(root)`).

---

## Local Development

> **Important:** Run Swinglytics over a local HTTP server rather than opening `index.html` via `file://`. Service Workers (`sw.js`), PWA installation, and browser storage/fetch APIs require an `http://localhost` or `https://` origin.

```powershell
# Using Node.js
npx serve .

# Or using Python
python -m http.server 8080
```

Then open `http://localhost:8080` (or the port printed by `serve`) in your browser.

---

## Privacy & Network Disclosures

- **Local-First Storage**: Your trades, partner capital settings, and strategies are stored locally in your browser's `localStorage`.
- **Live CMP Requests**: Refreshing live prices sends stock ticker symbols to Yahoo Finance (`query1.finance.yahoo.com`) via the `api.allorigins.win` CORS proxy.
- **Optional Firebase Cloud Sync**: Data is only sent to Firebase (`*.firebaseio.com` / `*.firebasedatabase.app`) if you explicitly configure and connect your own Firebase Realtime Database URL.
- **CDN Dependencies**: UI styling, charts, icons, fonts, and the Firebase SDK are loaded from `cdn.tailwindcss.com`, `cdn.jsdelivr.net`, `unpkg.com`, `fonts.googleapis.com`, and `www.gstatic.com`.
