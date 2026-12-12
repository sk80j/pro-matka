# PRO MATKA — Deployment, Admin Guide & Payment Setup

## 1. Architecture Overview
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, responsive mobile-first UI + full desktop RBAC Admin Console.
- **Backend**: Node.js + Express (`server.ts`) serving both REST `/api/*` endpoints and the compiled SPA on port `3000`.
- **Database**: SQLite (`better-sqlite3`) configured in **WAL mode** with foreign keys enabled and `IMMEDIATE` ACID transactions for every wallet debit, credit, bet submission, withdrawal hold/refund, and result settlement.
- **Security**:
  - Salted `scrypt` password hashing with `crypto.timingSafeEqual` verification.
  - Opaque 256-bit Bearer tokens stored SHA-256 hashed in `sessions` (never saved in browser `localStorage`/`sessionStorage`).
  - Idempotency keys (`bet_submissions.idempotency_key`) prevent duplicate submissions or double-spending.
  - Sliding-window rate limiting on auth, OTP, and betting endpoints.
  - Hardcoded server-side RBAC ceiling prohibiting `SUPPORT` accounts from mutating balances, rates, results, settings, or payment approvals.

---

## 2. Environment Variables (`.env`)
Copy `.env.example` to `.env` (or configure secrets in your hosting provider's Secrets panel):

| Variable | Required | Description |
| :--- | :--- | :--- |
| `PORT` | Optional (`3000`) | Listening HTTP port |
| `NODE_ENV` | Production: `production` | Enables static serving from `dist/` |
| `DATABASE_PATH` | Optional (defaults to `./data/app.db`) | Path to persistent SQLite database (no manual setup required; folder created automatically) |
| `ADMIN_OWNER_MOBILE` | Optional (`9999999999`) | Mobile number for env-configured Owner |
| `ADMIN_OWNER_PASSCODE` | Recommended for prod | Overrides first-run claimed Owner password |
| `APITXT_API_KEY` | Required for SMS OTP | Server-side APITxT Auth Key for SMS OTP login & phone verification (never exposed to browser) |
| `APITXT_TEMPLATE_ID` | Optional | Custom approved Indian DLT OTP Template ID (leave unset to use APITxT's default OTP route) |
| `APITXT_SENDER_ID` | Optional | Custom approved 6-character Indian DLT Sender ID |

*(Browser Web Push notifications are completely optional; in-app notifications work automatically without any VAPID keys.)*

---

## 3. Manual UPI & QR Payment Setup
PRO MATKA uses admin-verified manual UPI/QR payments (no third-party payment gateway keys are required):
1. Sign in to the Admin Console (`/admin`) with an `OWNER`, `ADMIN`, or `FINANCE` account.
2. Open **Deposits & Withdrawals** and fill out the **Manual UPI & QR Payment Settings** card:
   - Set your official **UPI ID** (e.g., `promatka@okhdfcbank`), **Payee Display Name**, and player instructions.
   - Upload your official **UPI QR Code** image (PNG, JPEG, or WebP up to 5 MB).
3. On the player **Wallet → Add Funds** screen, users view your QR code and UPI ID, complete the transfer in their UPI app, and submit the **Amount**, mandatory **UTR / Transaction ID**, and **Payment Screenshot**.
4. Funds are **never credited immediately**. Each deposit is stored as `PENDING_REVIEW` with user ID, amount, timestamp, UTR, and uploaded screenshot.
5. Admins inspect the UTR and click **View Payment Screenshot**, then **Approve & Credit Wallet** or **Reject**.
6. Duplicate UTRs are blocked at the database level, and atomic conditional status updates guarantee that a deposit request can never be approved or credited more than once.

---

## 4. Admin Panel & Roles Documentation
Access the Admin Console by clicking **Admin Panel** from the login screen or sidebar (or navigating to `/admin`).

### First-Run Owner Claim
- If `ADMIN_OWNER_PASSCODE` is unset and no Owner exists in the database yet, `/admin` displays a one-time **First-Run Owner Setup** form.
- Once claimed, the bootstrap endpoint locks permanently. Setting `ADMIN_OWNER_PASSCODE` in server secrets always overrides any claimed fallback hash.

### Roles & Enforced Permissions
- **OWNER**: Full access to all modules, settings, and Staff/Role management.
- **ADMIN**: Users, balances, markets, rates, bets, results, manual UPI/QR settings, deposits/withdrawals, branding, push notifications, settings, and audit logs.
- **FINANCE**: Dashboard, user lookup, manual balance adjustments (with mandatory reason), UPI/QR settings, deposit/withdrawal approvals, and audit logs.
- **SUPPORT**: Read-only user/bet inspection and account block/unblock with reason. **Strictly blocked on the server** from balance changes, rate edits, result publishing, UPI/QR edits, push notification settings, or payment approvals.

### Result Publishing & 1:00 AM Schedule
1. Open **Results & Settlement**, select the market and date, and enter valid 3-digit Open/Close Panas.
2. Click **Save Result Draft / Schedule** (use the **Preset 01:00 IST Schedule** button or any custom ISO timestamp for automatic scheduled publishing).
3. Click **Preview & Publish** to inspect affected bets, winner counts, total stakes, and total payouts before confirming.
4. Confirming atomically settles all matching `PENDING` bets, credits winners' wallets, updates Winning History with exact formulas, dispatches deduplicated **Result Published** notifications, and writes an audit record.

### Branding, Themes & Fonts Studio
1. Open **Branding & Appearance** (accessible to `OWNER` and `ADMIN` roles with `manage_settings` permission).
2. **Logos & App Icons**: Upload custom PNG, JPEG, or WebP images (up to 5 MB) for the **In-App Logo**, **External App Icon** (favicon, Apple Touch icon, notification icon, and `/manifest.webmanifest`), **Splash Launch Logo**, and **Login Showcase Banner**, or revert any slot to defaults.
3. **10 Premium Themes**: Preview all 10 distinct dark and light editions across real **Mobile Home Screen** and **Mobile Game Screen** previews (complete with theme-matched 3D icons and card/button treatments) live before clicking **Save & Apply Across App** or **Cancel & Restore Previous**.
4. **Fonts & Text Scale**: Configure Heading Font, Body Font (with full Hindi Devanagari + English support), and Global Text Scale (`Compact`, `Standard`, `Comfortable`, `Large`). Every change is persisted in SQLite and recorded in the audit log.

### Market-Open & Official Result Push Notifications
1. Open **Push Notifications** (accessible to `OWNER` and `ADMIN` roles with `manage_settings` permission).
2. Enable or disable **Market Open Notifications** and **Result Published Notifications**, and select the eligible audience (`All Active Players`, `Funded & Verified Players`, or `Active Bidders (Last 30 Days)`).
3. Notifications are triggered strictly on genuine `CLOSED → OPEN` market transitions or after an authorized result commits, with unique database deduplication keys preventing duplicate sends on repeated saves.
4. Inspect the **Notification Delivery Log** for event type, market, result/version reference, targeted users, push delivery counts, and timestamps.

---

## 5. Production Deployment, Persistent Storage & Backups
```bash
npm install
npm run build
NODE_ENV=production npm start
```
- **Persistent Volume Required**: Mount a persistent disk volume at `./data` (covering `./data/app.db`, `./data/uploads/qr/`, `./data/uploads/receipts/`, and `./data/uploads/branding/`). On platforms with ephemeral container filesystems (e.g., Render, Railway, Fly.io, Cloud Run without mounted persistent storage), attach a persistent disk/volume to `./data` so user accounts, wallet ledgers, deposits, logos, and theme settings persist across restarts and deployments. Never point `DATABASE_PATH` to `/tmp` or a temporary directory.
- **Hot Backups**: Schedule daily backups using SQLite's online backup API (`sqlite3 data/app.db ".backup /backups/app_$(date +%F).db"`) alongside backups of `./data/uploads/`.

