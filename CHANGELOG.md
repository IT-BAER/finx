# Changelog

All notable changes to this project are documented in this file.

## [Unreleased]

## [v1.6.4] - 2026-12-07

### Fixed
- Auto-update failed at the frontend build with "vite: not found" (the service environment sets NODE_ENV=production, so npm skipped dev dependencies). The update then stopped before the restart: new code on disk, old process running, and no retry. The frontend is now built with dev dependencies, and a frontend failure only logs a warning so the backend still restarts.
- Auto-update no longer stops when a file in the install folder belongs to root (for example after a manual `git pull` as root): the ownership fix runs only as root and cannot fail the update.
- If your server is stuck on an older version (install folder `/opt/finx`, service user `finx`): run `sudo chown -R finx:finx /opt/finx`, `sudo -u finx git -C /opt/finx fetch --tags`, `sudo -u finx git -C /opt/finx reset --hard v1.6.4`, then `sudo -u finx bash /opt/finx/scripts/update.sh v1.6.4` once.

## [v1.6.3] - 2026-12-07

### Added
- Web goals show the icons the next FinX Android app can save: Material icons (`mi:<name>`, 125 curated) and any emoji, besides the 10 classic keys. Unknown values show 🎯 and are kept unchanged when a goal is edited.

### Fixed
- The dashboard goals card used its own icon table, so some classic icons (home, education, emergency, health, other) showed the wrong emoji or 🎯.
- The contribute button text on a light goal color is black instead of an unreadable white.

### Security
- Dependencies updated within their version ranges, including react-router 7.18.7 (GHSA-2rq8-3rm6-2w8f, GHSA-qhgm-jj2j-75wj, GHSA-mjj8-rxh9-q8f5).

## [v1.6.2] - 2026-11-29

### Fixed
- Admin "Remove sample data" works more than once per server process and reports a failure instead of a false success: `scripts/cleanup-sample-data.js` uses the shared pool, deletes all sample rows in one transaction and rethrows errors. `npm run cleanup-db` runs the cleanup again (it only defined the function before).

## [v1.6.1] - 2026-11-29

### Fixed
- `GET /api/categories` returns the same id for a duplicate category name on every call: the row the user's subcategory links use, else the lowest id. An arbitrary pick could drop a linked subcategory from the list.
- The dashboard source filter (`source_ids`) also applies to daily expenses, weekly totals, income by date and recent transactions, and to expenses by category.

## [v1.6.0] - 2026-11-27

### Added
- **Transfers.** A transaction can have `type = 'transfer'` (source = from-account, target = to-account, no category). Transfers count in neither income nor expense totals. Clients that do not send `X-FinX-Features: transfers` (app 2.6 and older, a stale web bundle) never receive transfer rows, and their writes to a transfer answer 409 `TRANSFER_REQUIRES_UPDATE`.
- **Accounts and net worth.** Sources get `is_account`, account type, include-in-net-worth, archive and sort order, backfilled from history (migration 025). Balances follow one ledger rule (`utils/accountLedger.js`); a shared account has one ledger for every member with write access. New: `GET /api/accounts/net-worth` (12-month trend), `PUT /api/sources/:id/account`, `PUT /api/sources/order`.
- **Exclude from reports.** `transactions.exclude_from_reports` keeps a row out of income/expense totals, budget progress and reports; it still moves the account balance.
- **Subcategories.** One level of per-user parent links over the global categories (`PUT /api/categories/:id/parent`), roll-ups in reports, and a `category_ids` filter that expands a parent to its children.
- **Apply rules to past transactions.** `POST /api/merchant-rules/:key/preview` lists matching transactions; `POST /api/transactions/bulk-category` sets the category on the selected ones.
- **Web app.** Transfer type and exclude flag in the transaction form, an Accounts page with net worth, a category tree editor and a Rules page with apply to past transactions.
- **Backup before migrations.** When an update brings new migrations for an existing database, `scripts/migrate-db.js` first writes `backups/pre-migrate-<first migration>-<time>.dump` (pg_dump custom format, file mode 0600). `MIGRATE_BACKUP`: `auto` (default) continues with a warning when `pg_dump` is missing or fails, `required` stops the migration, `off` skips the backup. Old dumps are not deleted automatically.
- `GET /api/health` reports `apiVersion: 3` and the capabilities `transfers`, `excludeFromReports`, `accounts`, `subcategories` and `ruleApply`.

### Changed
- Every income/expense aggregate uses one inclusion rule (`utils/txnInclusion.js`).
- The web app stores an income as source = payer and target = own account, like the app.
- Renaming an account also renames its income-side target and the rules that name it. A rename onto a name in use answers 409 `NAME_TAKEN` or `NAME_IN_USE` instead of merging histories.

### Fixed
- **Web incomes with swapped sides.** Migration 025 repairs incomes that older web versions stored as account -> payer. App incomes whose target is already an own account are left unchanged.
- Shared-account source filters run in SQL, so page, count and totals agree.

## [v1.5.2] - 2026-11-08

### Security
- Dependabot alerts #191-#203 fixed. Backend: zod 4.6.7, body-parser 1.20.9, qs 6.16.2; minimatch 11.0.5 for the ESLint toolchain through an npm override, because typescript-eslint does not accept a fixed version yet. Frontend: zod 4.6.7, vite 6.4.5, follow-redirects 1.16.3. `npm audit` reports 0 vulnerabilities in both packages, dev dependencies included.

## [v1.5.1] - 2026-11-06

### Fixed
- **Pausing a recurring transaction stops it.** The server had no pause flag, so a paused rule kept creating transactions. A paused rule now creates nothing and is left out of upcoming bills. On resume, the dates missed during the pause are skipped (they count toward the maximum number of occurrences) instead of being created at once. Migration 023 adds the `is_active` column.

## [v1.5.0] - 2026-10-09

### Changed
- **Web frontend moved to Tailwind CSS 4.** Before the redesign, computed-style snapshots of 13 routes (desktop and phone, light and dark) showed no visible difference from the Tailwind 3 build.
- **Redesign aligned with myfinx.app.** Semantic colour tokens and a three-step corner radius scale; one KPI tile for Dashboard, Reports and Goals; one shape for inputs, selects and buttons, with the floating label notched into the input border; the neon button hover is back. Tone colours on KPI tiles and category chips meet WCAG AA contrast in all 5 palettes, light and dark. Cards stay flat (no glass).
- **One colour per category.** A category keeps the same colour in the donut, the legend and its chip on Dashboard and Reports.
- **Charts.** Donut charts are now SVG, with a centre label on hover and whole-percent shares that add up to 100 %. Bar and area axes use round tick values (0/50/100/150). Area charts fill to the zero line, and flat balance lines get extra headroom. Stacked bars round only their outer corners, and a small non-zero slice stays visible (at least 3 px).
- **New F logo** for the favicon and app icons. The favicon is a white F on the navy tile, so it is readable on dark browser tab bars.

### Removed
- chart.js, react-chartjs-2 and chartjs-plugin-datalabels (no remaining user), the unused Montserrat font load (no external font request) and the unused AmbientBackground component.

### Security
- Dependabot alerts #171-#190 fixed. Backend: proxy-addr 2.0.8, compression 1.8.2, morgan 1.12.1, moment 2.31.0, brace-expansion 1.1.21/2.1.7, express ^4.22.3 (body-parser 1.20.8, qs 6.16.0). Frontend: source-map-js 1.2.2, brace-expansion 2.1.7, postcss-selector-parser ^7.1.6. `npm audit --omit=dev` reports 0 vulnerabilities in both packages.

## [v1.4.3] - 2026-10-09

### Fixed
- **A fresh install stopped in `init.sql`.** It created the goals indexes before the `goals` table exists (migration 009), so a new database failed with "relation goals does not exist". The indexes are now created only when the table exists; migration 009 adds them on fresh installs. Existing installs are not affected because they skip `init.sql`.

## [v1.4.2] - 2026-10-09

### Fixed
- **Deleting an account failed with HTTP 500 for every user who had data.** The `user_id` foreign keys on transactions, sources, targets and categories were `NO ACTION`, so the database refused to delete the user. Migration 022 changes them: a user's transactions, sources and targets are now deleted with the account. Categories are a shared list used by all users, so they stay and only lose their owner (`ON DELETE SET NULL`); other users' transactions and vendor rules keep their category. If another user's transaction (shared account) points at a deleted user's source or target, that link is cleared and the transaction stays. Account self-deletion and admin user deletion both run in one database transaction. Error logs for these paths now include the database message.

## [v1.4.1] - 2026-10-09

### Fixed
- **Receipt scan failed on real receipts.** OCR models leave out the `source` field in their answer, because the prompt lists it as a fixed null. The response check required that field, so the scan was rejected with HTTP 502 and the app showed "receipt not readable". Missing description, category, source, target and date fields now count as null. Amount and type are still required.
- **Receipt scan could take the cash amount handed over instead of the total.** The prompt now names the total due (SUMME/TOTAL/GESAMT) and excludes the cash or card amount tendered (BAR/GEGEBEN) and the change (RUECKGELD).

## [v1.4.0] - 2026-10-02

### Added
- **Vendor rules are stored on the server.** New `merchant_rules` table (migration 021) and `/api/merchant-rules`: `GET /` lists the rules, `PUT`/`DELETE /:key` create, update or remove one rule by its normalized vendor key (idempotent, key trimmed and lowercased, max 100 characters), `POST /import` uploads up to 500 existing device rules once (existing server rules win). The Android app uses them to pick the category for a known vendor automatically.

### Fixed
- **AI chat found no transactions for multi-word searches.** The model often sends a search like "tanken tankstelle", and `query_transactions` matched that whole phrase as one substring, so it returned 0 rows and the chat claimed there had been no spending. The `q` filter now splits the search into words and matches a transaction when any word appears in its description, category, source or target.

## [v1.3.4] - 2026-09-04

### Security
- **Dependency refresh across both lockfiles.** Clears the `form-data` CRLF injection (high), `brace-expansion` denial of service (high) and `js-yaml` quadratic CPU consumption (high) advisories, among others. The frontend now reports no known advisories. `qs` is the exception: `express` and `body-parser` both require `qs ~6.15.1`, so the fixed 6.16.0 cannot be reached from a lockfile-only change and three moderate advisories remain until those packages are bumped. No `package.json` changes and no direct-dependency major bumps.

### Added
- **Owner attribution in AI chat.** `query_transactions` rows now carry the owner, and shared data also returns `by_owner` totals, so a question about a shared account can be answered per person.
- **Not-financial-advice line in the chat system prompt.**

### Fixed
- **Chat category lookups returned nothing.** The model guessed category ids because no tool listed them, so a filtered query matched no rows and the answer claimed there had been no spending. Chat now has a `list_categories` tool, the `category_id` filter matches every category row with the same name, and the prompt uses the informal register.
- **Affordability questions** are now answered from the user's own data instead of being deflected as advice.

## [v1.3.3] - 2026-08-22

### Added
- **Optional monthly cost cap for AI chat.** Each chat turn's token usage is now tracked per user per UTC calendar month. Set `CHAT_MONTHLY_COST_CAP_USD` to enable a hard cap (disabled by default here, since this is self-hosted with your own OpenRouter key) — once the tracked cost reaches it, the endpoint answers 429 instead of calling the model. A ledger write failure never fails the turn, and tokens already spent are still recorded even if the model call itself errors mid-turn.
- **Tighter per-turn bounds.** Tool round-trips capped at 3 (was 5), model responses capped at 500 tokens (was 700), `query_transactions` row limit capped at 30 (was 50), and only the last 8 messages of a client thread are sent to the model regardless of how long the conversation has grown (the request schema still accepts up to 20).

## [v1.3.2] - 2026-08-22

### Added
- **AI financial chat.** `POST /api/ai/chat` answers read-only questions about your own transactions, category spending and account balances, running a tool-calling agent loop (query transactions, category breakdown, account balances) scoped to the authed user plus anyone who shared with them, capped at 5 tool round-trips per message. Gated the same way as the other AI endpoints here — admin-only by default, or every user when `AI_ALLOW_NON_ADMIN=true` — since this is self-hosted with your own OpenRouter key. Nothing is persisted; the client resends the thread each turn.

### Fixed
- **`GET /transactions` now honors `category_id`.** The filter was accepted by the controller but silently stripped by request validation before it arrived, so filtering the transaction list by category over the API had no effect.

## [v1.3.1] - 2026-08-22

### Fixed
- **Account balances no longer list the people who pay you.** Recording an income also creates a `sources` row for the payer, so `GET /transactions/balances` reported employers and refund senders as accounts holding a negative balance. A source is now listed only when it is used like an account: spent from (the source of at least one expense), receiving income through its same-named `targets` row, or carrying a non-zero opening balance. An account you only ever pay into still appears; a brand-new account with no transactions and a zero opening balance stays hidden until it has either.

## [v1.3.0] - 2026-08-22

### Added
- **Per-account balances.** `GET /transactions/balances` answers one balance per accessible account, computed as the account's opening balance plus its all-time net. "Net" counts both sides of an account: expenses through `transactions.source_id` and incomes through the same-named `targets` row, so a shared account no longer reads as expenses-only. The response also carries the summed total. `PUT /sources/:id/opening-balance` restates the opening figure and is owner-only, because a shared account has a single balance. Migration `019-account-balances.sql` adds `sources.opening_balance NUMERIC(14,2) NOT NULL DEFAULT 0` and runs automatically on start.
- **Voice entry endpoint.** `POST /api/ai/parse-speech` turns a spoken transcript into a transaction, a goal, or a goal contribution for the mobile app. Speech recognition itself stays on the device; only the resulting text is sent, and only after the user has accepted the AI data consent.

### Changed
- **The transactions list is sorted and filtered by the server.** `GET /transactions` now accepts whitelisted sort and order parameters plus a type filter, and answers the first page with a total count and running income, expense and net figures for the whole filtered set, not just the page. This matches the managed server and keeps the mobile ledger correct across pagination.

### Fixed
- **Date filtering on `GET /transactions` reached SQL for the first time.** The controller read `start_date`/`end_date` while the request validator only accepted `startDate`/`endDate`, so a date range was silently dropped.
- **The transactions count query kept its source-filter bind parameters**, so a filtered list's count matches the rows it returns.

## [v1.2.9] - 2026-06-24

### Fixed
- **The dashboard balance-trend and largest-expenses cards no longer render empty.** The source-filter change in v1.2.7 removed the `filteredMonthly` helper but left two references to it, so the dashboard's derived-insights effect threw a `ReferenceError` partway through and silently skipped everything computed after it — the per-source balance trend, the top-5 expenses, the month's category breakdown and recent-transactions list. The helper (the current-month slice of the source-filtered transactions) is restored.

## [v1.2.8] - 2026-06-24

### Changed
- **The dashboard and reports source filter now lists only your spending accounts**, not every income payer. A source that only appears as the payer on an income (never spent from) was cluttering the filter; the web filter now shows only accounts you actually spend from (sources used as the `source_id` on at least one expense), and still marks shared accounts with the owner's name. This mirrors the mobile app's account filter. Client-side change (the shared `/sharing/sources` endpoint is unchanged, so the sharing-setup picker still lists every source).

## [v1.2.7] - 2026-06-24

### Fixed
- **The source filter now includes a filtered account's income, not just its expenses.** An account is a `sources` row on its expenses but a `targets` row on its incomes (separate tables, joined only by name), so the dashboard/transactions source filter — which matched only `source_id` — silently dropped every income on a filtered account (a shared account showed expenses but no incomes). `GET /transactions` and `/transactions/dashboard` now accept a `source_ids` filter that matches **both** the source (expense) and target (income) side, resolving the income side per owner by name; the dashboard cache key includes the active filter.
- **Web dashboard totals under a source filter now come from the server** rather than a fragile client-side recompute, so a filtered (including shared) account's income and expense cards are correct.

## [v1.2.6] - 2026-06-13

### Security
- **Cleared all production dependency vulnerabilities (Dependabot 40 → build-time-only residue).** Backend: removed the unused Expo client packages (`expo-document-picker`, `expo-file-system`, `expo-sharing`) and the unused `react` dependency, which eliminated the `shell-quote` (critical) and `@xmldom/xmldom` (high) advisories they dragged in; bumped `uuid` 9 → 11 (patched, `require()` usage unaffected) and patched `body-parser`/`express`/`qs` within their majors → **backend 0 known vulnerabilities**. Frontend: patched `axios` → 1.17, `react-router(-dom)` → 7.17, `postcss` → 8.5, and `follow-redirects` (all within-major, build verified).
- **Deferred:** the remaining `esbuild`/`vite` advisories are **build-time only** (dev-server / Deno binary resolution) and never execute on the deployed server, which serves pre-built static assets — so they pose no production risk. Their npm fix requires the Vite 8 (Rolldown) migration, which breaks the current build and is deferred to a dedicated change.

## [v1.2.5] - 2026-06-13

### Fixed
- **Receipt OCR no longer fabricates a transaction from a blank or non-receipt photo**: the OCR prompt previously *commanded* extraction with no escape hatch, so a blank/black image or a non-receipt photo made the vision model invent a plausible merchant + amount (e.g. "REWE €10.50"). The prompt now tells the model to first decide whether the image is a readable receipt and return `is_receipt: false` with null fields when it is blank, too dark, or not a receipt — never guessing. The response schema carries the `is_receipt` flag through to the client, which rejects the scan instead of pre-filling fabricated data. (The client also short-circuits a pure-blank image before any model call.)

## [v1.2.4] - 2026-06-12

### Fixed
- **Editing a shared transaction no longer fails with `404 Category not found`**: the update endpoint enforced per-owner category ownership (`Category.findByIdForUser(category_id, ownerId)`), so saving an edit to a transaction whose category is owned by the *other* party in a write-share was rejected with `404` — and the native client, treating it as a transient failure, silently discarded the change on the next pull-to-refresh. Category validation on update now mirrors create: a numeric `category_id` is accepted whenever it refers to an existing category, regardless of owner (categories are global by name/id in FinX). Editing any field (amount, description, source/target, date, category) on a shared transaction now persists.

## [v1.2.3] - 2026-06-06

### Fixed
- **Native-app transaction categories now persist on create**: the create endpoint previously resolved a category only from a `category` *name* and silently ignored a numeric `category_id`. Native clients send the category as a `category_id`, so every transaction created from the app was saved uncategorised — while edits were unaffected because the update endpoint already honoured `category_id`. Create now accepts `category_id` as a fallback when no name is supplied, validating that it refers to an existing category, and duplicate detection resolves the category name from that id so id-based creates are matched correctly. The web app (which sends the category name) is unchanged.

## [v1.2.2] - 2026-06-01

### Fixed
- **Silent session refresh — no more spurious re-logins**: refresh-token rotation now tolerates benign races. A single-use refresh token re-presented within a 60-second grace window (e.g. a client retrying a refresh whose response was lost, or two near-simultaneous refreshes) is re-issued instead of being treated as a reuse attack and revoking the entire token family — which previously forced the user to log in again. Genuinely old or unknown tokens still revoke the family. Migration `018-refresh-token-rotation-grace.sql` adds `previous_token_hash` / `previous_rotated_at` to `refresh_tokens` (additive, idempotent).

## [v1.2.1] - 2026-05-31

### Added
- **Recurring reminder fields**: `recurring_transactions` now persists `reminder_enabled` (bool, default false) and `reminder_lead` (`day`|`week`|`month`, default `week`). Create and update endpoints accept and sanitize both; `GET /api/recurring-transactions` returns them. Enables the mobile client's recurring renewal reminder notifications. Migration `017-add-recurring-reminder-fields.sql` adds the columns idempotently.

## [v1.2.0] - 2026-05-29

### Added
- **Cross-user transaction mirroring**: When a user records a transaction whose counterparty matches a source that another user has write-shared with them, FinX now creates a mirrored, opposite-type transaction owned by that user. An expense paid to a shared account appears as income for the account owner, and vice versa. Mirrors preserve amount, date, description, category, and source/target names (resolved/created in the owner's namespace); only the owner and type differ.
- **Mirror tracking**: New `mirrored_from_transaction_id` column on `transactions` (FK `ON DELETE SET NULL`, indexed) links each mirror to its origin. Updates re-sync the mirror and deletes remove it; loops are prevented (a mirror never spawns another mirror).
- **Shared source names in `shared-with-me`**: `GET /api/sharing/shared-with-me` now returns `source_filter_names` for each permission (resolved from the owner's source ids; a NULL filter resolves to all the owner's source names) so clients can flag shared entries in pickers.

### Security
- AI endpoint: zod request schema, per-item/array length caps, prompt-injection delimiting
- AI endpoint: per-user hourly (60) and daily (300) rate limits keyed on user id
- AI endpoint: 32 KB payload cap (returns `413 AI_PAYLOAD_TOO_LARGE`)
- AI endpoint: response schema enforcement (Zod) — reject malformed LLM output before forwarding to client
- AI endpoint: token-usage audit log per call (`aiAudit purpose=… user=… model=… …Tokens=…`)

### Self-hosted only
- AI endpoint defaults to admin-only; set `AI_ALLOW_NON_ADMIN=true` to open to all authenticated users
- Removed `GET /api/ai/key` endpoint — clients no longer fetch managed keys; the server proxies AI calls via `POST /api/ai/parse`

## [v1.1.1] - 2026-05-25

### Added
- **Managed AI notification parsing**: `GET /api/ai/key` endpoint returns the server-configured OpenRouter API key to authenticated users. The mobile app uses this key for AI-powered notification parsing. Set `OPENROUTER_API_KEY` in `.env` to enable.
- **Startup warning**: Server logs a warning at boot if `OPENROUTER_API_KEY` is not set.

## [v1.1.0] - 2026-05-19

### Added
- **Server-side transaction pagination**: `GET /api/transactions` now returns a `pagination` envelope `{ limit, offset, total, hasMore }` alongside the `transactions` array. `total` is included only on the first page (`offset=0`) to avoid COUNT overhead on subsequent pages.
- **API capability flag**: `GET /api/health` now returns `{ apiVersion: 2, capabilities: { transactionsPagination: true } }`. Mobile clients gate on this flag to decide between paginated and legacy single-pull mode.
- **Composite DB index**: `idx_transactions_user_date_id ON transactions (user_id, date DESC, id DESC)` improves paginated query performance.

## [v1.0.2] - 2026-07-15

### Fixed
- **Sources and targets API**: `GET /sources` and `GET /targets` now return `{id, name}` objects instead of plain name strings. Dashboard source lookup by ID now works correctly and the web frontend delete/edit flows are consistent. Self-hosted and managed server formats are now identical.

## [v1.0.1] - 2026-04-28

### Fixed
- **Recurring transactions on shared data**: Marking a shared transaction as recurring now correctly preserves the recurring icon and links the rule to the data owner instead of the editing user. Previously the `recurring_transaction_id` update silently failed for cross-user transactions.
- **Category preservation in auto-generated occurrences**: Recurring rules created via shared edits now resolve the category to the rule owner's same-named category, so cron-generated transactions retain their category instead of falling back to NULL.
- **Recurring rule deletion across users**: `DELETE` of a recurring rule now clears `recurring_transaction_id` on linked transactions regardless of owner.

### Changed
- **Recurring icon position**: Moved the recurring indicator on the Transactions list — desktop shows it right-aligned in the date column; mobile shows it above the amount on the right side.

## [v1.0.0] - 2026-04-12

### Added
- **Admin Dashboard**: Full admin dashboard with stats, user overview, server health, activity, audit logs, and error logs
  - New backend controller `adminDashboardController.js` with 6 API endpoints
  - Frontend page `AdminDashboard.jsx` with tabbed interface
  - Admin routes in `routes/admin.js`
- **SummaryCards**: Dashboard summary cards component synced from managed version
- **Translations**: All 10 language files synced with latest keys from managed version (admin dashboard, insight cards, etc.)

### Changed
- **UI Redesign**: Static, flat design without animations
  - Replaced animated `AmbientBackground` (canvas particles, grid, glows) with a static dark-blue near-black background (`#030712`)
  - Dark theme uses solid colors: `#0f172a` surface, `#1e293b` borders (no glassmorphism/transparency/blur)
  - Cards: flat with `0.5rem` border-radius, no entrance animations, no hover effects
  - Buttons: no hover lift/scale/glow animations
  - FAB: flat accent color, no gradient or hover scale
- **Charts Simplified**:
  - Tooltips: static solid background, no spring animations, no backdrop blur, no scale transitions
  - Date pills: static positioning, no spring physics
  - Bar chart: simple ease-out transitions instead of spring physics
  - Area chart: static crosshairs, dots, and spotlight (no spring-animated SVG)
  - Removed unused `AnimatePresence` and `useSpring` framer-motion imports

### Removed
- **Insight Cards**: Removed NetWorth, SafeToSpend, UpcomingBills, SpendingPace cards from the dashboard

---

## [v0.8.7] - 2026-01-25

### Removed (Backend)
- **Push Notifications**: Removed all FCM/Firebase push notification infrastructure
  - Aligns with mobile app v0.9.6 which switched to SSE + background-fetch
  - Deleted: `services/fcm.js`, `models/DeviceToken.js`, `controllers/pushController.js`, `routes/push.js`
  - Removed `device_tokens` table from database schema
  - Removed `firebase-admin` dependency from package.json

### Added (Frontend)
- **Translation Keys**: Added new translation keys to all 10 language files:
  - `calendarWeekShort`: Abbreviated calendar week labels (CW, KW, S, W, T, Н, 周)
  - `unknown`: Label for unknown/unspecified values
  - `currencySymbol`: Locale-appropriate currency symbols ($, €, zł, ₽, ¥)

### Improved (Frontend)
- **Localization**: Extended locale support from 2 languages (English, German) to all 10 supported languages
  - Created centralized `getLocaleString()` utility in `utils/locale.js`
  - Date formatting now uses proper BCP 47 locale codes for all languages:
    - English (en-US), German (de-DE), Spanish (es-ES), French (fr-FR), Italian (it-IT)
    - Portuguese (pt-PT), Dutch (nl-NL), Polish (pl-PL), Russian (ru-RU), Chinese (zh-CN)

- **Chart Labels**: Updated all chart components to use locale-aware date formatting
  - `DailyExpensesChart.jsx`: Weekly labels now show localized weekday abbreviations
  - `PerSourceExpensesTrend.jsx`: Monthly labels use localized month names
  - `PerSourceBalanceTrend.jsx`: All time range labels now properly localized
  - `Dashboard.jsx`: Month display and weekday formatting use correct locales
  - `Reports.jsx`: All date labels (weekly, monthly, yearly) now locale-aware

### Fixed (Frontend)
- **Hardcoded Strings**: Replaced hardcoded German/English patterns with proper translations
  - Default target "Misc"/"Sonstiges" now uses `t("misc")` translation
  - Currency symbol display now uses `t("currencySymbol")` instead of hardcoded € or $

---

## [v0.8.6] - 2026-01-21

### Security
- Updated `tar` package to fix CVE-2026-23950 (race condition via Unicode collisions)
- Updated `undici` package to fix decompression chain vulnerability in Node.js Fetch API
- Updated `react-router` and `react-router-dom` in frontend to fix multiple vulnerabilities:
  - CSRF issue in Action/Server Action Request Processing
  - XSS via Open Redirects
  - SSR XSS in ScrollRestoration
  - Unexpected external redirect via untrusted paths

---

## [v0.8.3] - 2026-01-09

### fix

- **Rate Limiting**: Refactored rate limiting with tiered approach for finance apps
  - Previous config was too strict (only 10 auth requests per 15 min including token refresh!)
  - New global limit: 120 requests per minute (handles sync bursts)
  - Auth-specific limiters per endpoint:
    - Login/Register: 15 failed attempts per 15 min (bruteforce protection)
    - Token Refresh: 20 requests per minute (mobile background sync friendly)
    - Password Change: 5 attempts per hour
    - Account Deletion: 3 attempts per 24 hours
  - Transaction/Recurring routes: 60 writes per minute
  - Token refresh now separate from login - won't block legitimate refresh calls
  - Successful requests skipped for login/register (won't lock out legitimate users)
  - Using `standardHeaders: "draft-7"` for modern rate limit headers

## [v0.8.2] - 2026-01-08

### fix

- **Reports**: Fixed Balance Trend (Saldoentwicklung) chart discrepancy between web and mobile
  - Added initial balance calculation from transactions BEFORE the selected date range
  - Web now shows actual running balance (like mobile) instead of cumulative change from zero
  - Refactored source ID extraction into reusable helper function for consistency
  - Both "Other" aggregated sources and individual sources now include initial balance

- **Reports**: Fixed time-range-aware average expense calculations on web
  - Weekly view: Shows average daily expenses (total / days)
  - Monthly view: Shows average weekly expenses (total / weeks)  
  - Yearly view: Shows average monthly expenses (total / 12)
  - Dynamic label updates based on selected time range

- **Database**: Fixed DATE type timezone issues in PostgreSQL
  - Configured pg driver to return DATE types as strings (YYYY-MM-DD) instead of JavaScript Date objects
  - Prevents server timezone from shifting dates during serialization
  - Ensures consistent date handling across all environments

## [v0.8.1] - 2026-01-07

### fix

- **Validation**: Fixed crash in Zod error formatting middleware
  - Added defensive null check in `formatZodErrors` function
  - Handle cases where `error.errors` is undefined by falling back to `error.issues`
  - Added safe property access with optional chaining to prevent unhandled rejections
  - Prevents server crash when validation errors have unexpected structure

- **Validation**: Allow category_id, source_id, target_id in transaction schema
  - Mobile app sends ID-based references alongside name-based references
  - Added `category_id`, `source_id`, `target_id` as optional fields to `createTransactionSchema`
  - Fixes 400 Bad Request error when creating transactions from mobile app

## [v0.8.0] - 2026-01-03

### feat

#### TypeScript & React Query Integration
- **TypeScript**: Added TypeScript support to frontend with strict type checking
  - Created `tsconfig.json` with modern TypeScript 5.x configuration
  - Added comprehensive type definitions in `frontend/src/types/index.ts`
  - Type definitions for Transaction, Category, Source, Target, Goal, User, and more
  - Added `vite-env.d.ts` for Vite environment types
- **React Query**: Integrated TanStack React Query v5 for server state management
  - Created `frontend/src/lib/queryClient.ts` with optimized configuration (5min staleTime, 30min gcTime)
  - Created comprehensive `frontend/src/hooks/useQueries.ts` with 25+ custom hooks
  - Query hooks: `useCategories`, `useSources`, `useTargets`, `useTransaction`, `useGoals`, `useInfiniteTransactions`
  - Mutation hooks: `useCreateTransaction`, `useUpdateTransaction`, `useDeleteTransaction`
  - Goal hooks: `useCreateGoal`, `useUpdateGoal`, `useDeleteGoal`, `useAddGoalContribution`
  - Admin hooks: `useAdminUsers`, `useCreateAdminUser`, `useUpdateAdminUser`, `useDeleteAdminUser`
  - Sharing hooks: `useSharingPermissions`, `useSharedWithMe`, `useSharingUsers`, `useSharingSources`, `useCreateSharingPermission`, `useUpdateSharingPermission`, `useDeleteSharingPermission`
  - Dashboard and profile hooks: `useDashboardSummary`, `useUserProfile`, `useUpdateUserProfile`
  - Automatic cache invalidation on mutations with cross-query coordination

#### Backend Validation with Zod
- **Validation**: Added Zod schema validation middleware
  - Created `middleware/validation/schemas.js` with comprehensive validation schemas
  - Created `middleware/validation/index.js` with reusable validation middleware
  - Validation for transactions (create/update), goals, sharing permissions
  - Type coercion for numeric fields, date validation, enum constraints
  - Human-readable error messages for validation failures
- **API Routes**: Applied Zod validation to all major API endpoints
  - Transaction routes: create, update validated with body schemas
  - Goal routes: create, update, contribution endpoints validated
  - Sharing routes: create, update permission validated
  - Auth routes: login validated

#### Database Performance Optimization
- **Indexes**: Added database migration for performance indexes
  - Created `database/migrations/011-add-performance-indexes.sql`
  - Composite index on `transactions(user_id, date)` for faster date-range queries
  - Index on `transactions(category_id)` for category filtering
  - Index on `transactions(source_id)` for source filtering
  - Index on `transactions(target_id)` for target filtering
  - Index on `transactions(recurring_transaction_id)` for recurring lookups
  - Index on `goals(user_id)` for user goal queries

#### Internationalization Expansion
- **Languages**: Added 8 new translation files for broader international support
  - Spanish (`es.js`), French (`fr.js`), Italian (`it.js`)
  - Dutch (`nl.js`), Polish (`pl.js`), Portuguese (`pt.js`)
  - Russian (`ru.js`), Chinese (`zh.js`)
  - Complete translations for all UI strings (350+ keys per language)
- **Translation Updates**: Enhanced English and German translations
  - Added new keys for About page, settings, goals, validation errors
  - Improved translation coverage for edge cases

#### New About Page
- **About**: Created new About page (`frontend/src/pages/About.jsx`)
  - Displays app version and build information
  - Shows changelog highlights
  - Links to documentation and support
  - Accessible from Settings page

#### Page Animations
- **Animations**: Created `frontend/src/components/AnimatedPage.jsx`
  - Reusable animation wrapper components
  - Smooth page transitions using Framer Motion
  - `AnimatedPage`, `AnimatedSection`, `AnimatedStagger`, `AnimatedItem` components
  - Consistent animation patterns across the application
- **Motion Theme**: Enhanced `frontend/src/utils/motionTheme.js`
  - Centralized animation configuration
  - Consistent timing and easing functions

#### UI/UX Improvements
- **Settings Page**: Complete redesign with improved layout
  - Reorganized into logical sections (Profile, Appearance, Privacy, etc.)
  - Better mobile responsiveness
  - Improved accessibility
- **Settings Page**: Income Tracking Toggle
  - Added user preference to disable income tracking (expense-only mode)
  - Backend support in User model for `income_tracking_disabled` field
  - Conditional UI rendering based on preference
- **Dashboard**: Source filtering improvements
  - Better handling of shared sources in filter dropdown
  - Display owner name for shared sources
- **Goals Page**: Enhanced with React Query
  - Faster data loading with caching
  - Automatic refresh on goal updates

### Pages Migrated to React Query
- `AddTransaction.jsx` - Uses `useCategories`, `useSources`, `useTargets`
- `EditTransaction.jsx` - Uses `useCategories`, `useSources`, `useTargets`, `useTransaction`
- `Goals.jsx` - Uses `useGoals` and goal mutation hooks
- `UserManagement.jsx` - Uses admin user hooks
- `ShareData.jsx` - Uses sharing permission hooks
- `EditSharing.jsx` - Uses sharing hooks
- `Transactions.jsx` - Uses `useDeleteTransaction` with event-based refresh
- `Dashboard.jsx` - Event-based refresh integration
- `Reports.jsx` - Event-based refresh integration

### fix
- **Infinite Scroll**: Updated `useInfiniteTransactions` hook to use `getAllTransactions` with proper offline merge
- **Mutation Sync**: All transaction mutations now dispatch custom events (`transactionAdded`, `transactionUpdated`, `transactionDeleted`, `dataRefreshNeeded`) for backward compatibility with event-based refresh patterns

### chore
- Added `@tanstack/react-query` v5.x dependency
- Added `@tanstack/react-query-devtools` for development debugging
- Added `zod` v3.x dependency for schema validation
- Added TypeScript dependencies (`typescript`, type definitions)
- Updated ESLint configuration for TypeScript support
- Created hooks barrel export (`frontend/src/hooks/index.ts`)
- Created lib barrel export (`frontend/src/lib/index.ts`)
- Added sample data insertion script (`scripts/insert-sample-data.sql`)
- Added new logo assets in `frontend/public/logos/`
- Added info icon in `frontend/public/icons/`
- Removed PWA-related files (InstallButton, InstallPrompt, PWAStatus, PWAUpdatePrompt, pwa.js)
- Updated package versions to 0.8.0

### removed
- **PWA**: Removed Progressive Web App functionality
  - Removed `InstallButton.jsx`, `InstallPrompt.jsx` components
  - Removed `PWAStatus.jsx`, `PWAUpdatePrompt.jsx` components
  - Removed `frontend/src/utils/pwa.js` utility
  - Removed `frontend/manifest.webmanifest`
  - Removed PWA-related Vite configuration
  - Removed PWA documentation (`docs/PWA-README.md`)

## [v0.7.4] - 2026-01-01

### feat
- **Caching**: Redis caching integration with in-memory LRU fallback
- **Caching**: Dashboard data caching with automatic invalidation on transaction changes
- **Authentication**: Refresh token flow with secure token rotation
- **Authentication**: Token family tracking for reuse attack detection
- **Real-time**: SSE endpoint improvements for mobile app support

### chore
- Added `ioredis` dependency for Redis support
- Added Redis installation option to setup.sh

## [v0.7.3] - 2025-12-13

### fix
- **Recurring Transactions**: Fixed end-of-month scheduling bug (e.g., Jan 31 -> Feb 28) using UTC-safe date logic
- **Recurring Transactions**: Enforced data integrity by verifying category ownership on creation/update
- **Recurring Transactions**: Prevented duplicate rule creation (same title/amount/start date)
- **Recurring Transactions**: Improved critical error logging for category mismatches

### feat
- **Services**: Integrated centralized logging system (Winston) + HTTP request logging (Morgan) for better observability

### security
- **Frontend Dependencies**: Resolved high-severity vulnerability in `glob` (via `npm audit fix`)

### chore
- Updated backend version to 0.7.3 and frontend to 0.7.2

## [v0.7.2] - 2025-12-13

### feat
- **Recurring Transactions**: Implemented `GET /api/recurring-transactions` endpoint
  - Added `getAllRecurringTransactions` controller logic
  - Added `findAllByUserId` method to RecurringTransaction model
  - Enables fetching all recurring rules for the authenticated user (critical for mobile app support)

### chore
- Updated version numbers to 0.7.2 across package.json files

## [v0.7.1] - 2025-12-08

### fix
- **Sharing**: Fixed 500 error in shared transactions fetch
  - Added missing `hasPermission` method to SharingPermission model
  - Resolved crash when verifying access rights for shared resources

### chore
- Updated version numbers to 0.7.1 across package.json files

## [v0.7.0] - 2025-11-26

### feat
- **Goals**: New savings goals feature for tracking financial targets
  - Create, edit, and delete savings goals with custom names, target amounts, and deadlines
  - Visual progress bars showing current amount vs target
  - Add contributions to goals with optional notes
  - Goal icons (savings, vacation, car, home, education, emergency, gift, tech, health)
  - Customizable goal colors (10 color options)
  - Summary dashboard showing total saved, total target, active goals, and overall progress
  - Mark goals as completed with celebration indicator
  - Filter toggle to show/hide completed goals (preference persists in localStorage)
  - Deadline tracking with overdue/near-deadline warnings
- **Navigation**: Goals page added to mobile bottom navigation (replaces Settings)
- **Navigation**: Goals page added to desktop sidebar navigation
- **Database**: New goals and goal_contributions tables with auto-updating triggers
- **API**: Full CRUD endpoints for goals at /api/goals
- **i18n**: Complete English and German translations for goals feature (40+ keys)

### fix
- **Swipe Navigation**: Fixed swipeable-wrapper not filling viewport height
  - Added CSS for .swipeable-wrapper flex container
  - Set min-height on .swipeable-page for full swipe detection area

### chore
- Updated version numbers to 0.7.0 across package.json files

## [v0.6.4] - 2025-10-15

### feat
- **Real-time Sync**: Recurring transaction changes now broadcast to all connected devices via SSE
  - Backend emits recurring:create, recurring:update, and recurring:delete events
  - Frontend automatically refreshes when other users or devices modify recurring transactions
  - Ensures immediate visibility of changes across all sessions

### fix
- **Recurring Transactions**: Fixed recurring transaction icon not appearing on newly created transactions
  - Frontend: Added recurring transaction creation logic to AddTransaction page
  - Frontend: Fixed offlineAPI snapshot mapping to include recurring_id field
  - Backend: recurringTransactionController now updates transaction.recurring_transaction_id after creating recurring rule
  - Resolved bidirectional relationship issue between transactions and recurring rules
- **Recurring Transactions**: Fixed date format warnings in EditTransaction page
  - HTML date inputs now receive proper yyyy-MM-dd format instead of ISO timestamps
- **Recurring Transactions**: Fixed timezone issue causing date shifts in end dates
  - Backend now preserves yyyy-MM-dd format dates without timezone conversion
  - Prevents dates like 2025-10-16 from shifting to 2025-10-15
- **Recurring Transactions**: Fixed prefetch transaction cache not clearing on recurring changes
  - Real-time updates now properly clear all relevant caches for immediate UI refresh
- **Installation**: Fixed setup.sh to correctly install latest GitHub release instead of arbitrary versions
  - Installer now properly uses release archive when detected via GitHub API
  - Added `--strip-components=1` for correct archive extraction
  - Removes existing .git directory when switching from git-based to archive-based installation
  - Ensures users always get the actual latest release instead of older cached versions

### security  
- **Frontend Dependencies**: Updated PostCSS from 8.5.6 to 8.4.49 for latest security patches
- **Frontend Dependencies**: Updated vite-plugin-pwa from 0.21.2 to 1.1.0 for security improvements and Vite 6+ compatibility

### chore
- Updated version numbers to 0.6.4 across package.json files

## [v0.6.3] - 2025-10-12

### feat
- **Recurring Transactions**: Auto-created transactions now properly include category, source, and target fields
- **Recurring Transactions**: Auto-created transactions now display recurring icon (🔁) in transaction lists
- **Recurring Transactions**: Added ability to edit recurring transaction rules through any auto-created transaction
- **Database**: Added `recurring_transaction_id` column to transactions table for better tracking

### fix
- **Recurring Processor**: Added category validation to ensure categories exist before creating transactions
- **Recurring Processor**: Enhanced logging to show which fields (category, source, target) are set when creating transactions
- **API**: Updated transaction queries to properly return recurring transaction data for auto-created transactions

### chore
- Added database migration 008 for recurring_transaction_id column
- Updated version numbers to 0.6.3 across package.json files

## [v0.6.2] - 2025-10-10

### security
- **Build tooling**: Upgraded Vite stack to 6.3.6 / @vitejs/plugin-react 5.0.4 to pick up fs.strict HTML guard and sirv 3.0.2 fixes ([vite@6.3.6](https://github.com/vitejs/vite/releases/tag/v6.3.6))
- **HTTP client**: Bumped axios to 1.12.x to keep pace with upstream fetch interoperability hardening ([axios@1.12.2](https://github.com/axios/axios/releases/tag/v1.12.2))

### chore
- Raised minimum Node.js version to 20.19+ per Vite 6 guidance
- Regenerated frontend lockfile to reflect the dependency updates above

## [v0.6.1] - 2025-09-10

### feat
- **PWA**: User-controlled update flow - service workers wait for explicit user confirmation instead of auto-updating
- **PWA**: Added 30-minute snooze for "Not now" option with localStorage persistence
- **UI**: Version badge component with GitHub link in footer
- **UI**: Dropdown components now show max 6 entries with smooth scrolling

### fix
- **PWA**: Removed forced reload after 5 seconds when dismissing update prompt
- **Charts**: Improved label alignment under bars in "Source Spending by Category" chart
- **Migration**: Fixed income source cleanup migration (007) logic to prevent failures

### chore
- Updated version numbers to 0.6.1 across package.json files

## [v0.6.0] - 2025-09-09

Summary
- Major release aggregating all changes since v0.5.2 (includes v0.5.3–v0.5.5), with unified charts/layouts, improved filtering & sharing, PWA updates, and various fixes.

Highlights
- UI & Charts:
  - Unified Reports with Dashboard visuals: removed “Income vs Expenses” on Reports, placed “Source Category Breakdown” next to “Expenses by Category” on desktop, moved “Balance Trend” below; unified card heights (md:h-[370px]).
  - Dashboard: “Balance Trend” full-width on desktop (lg:col-span-2) with unified height.
  - New reusable components: PerSourceExpensesTrend, PerSourceBalanceTrend, DailyExpensesChart, SummaryCards, ChartLegend.
  - Chart improvements: theme-aware legends, improved color palettes and borders, percentage data labels, and dark-mode label color fixes.
- Filtering & Sharing:
  - Source filter dropdowns added to Dashboard and Reports (icon-only trigger).
  - Persist selected sources per user and per page via localStorage.
  - Enhanced shared source display names (e.g., “Source (Owner)”); getUserSources returns owned and shared sources respecting permissions/filters; improved filtering consistency and summary calculations.
- PWA:
  - Service worker registers only in production (fixes dev MIME errors) while preserving update notifications with skip-waiting modal.
- Data & Backend:
  - Name normalization across category/source/target (trim, case-insensitive) and controller lookups with LOWER(TRIM).
  - Sharing controller includes owner info in source queries; strengthened validation and ownership checks.
  - Optimized income transaction handling with automatic migration.
  - Utilities for income source cleanup to migrate misclassified income sources to targets.
- Fixes:
  - Filter icon vertical alignment with titles; typography leading consistency.
  - Source filtering edge cases; corrected filtered summary and daily-expense calculations.
  - Dark-mode chart label visibility; mobile padding for prefixed inputs.
- Performance / UX:
  - Improved offline caching and resource freshness; transaction deduplication.
  - Real-time chart updates with source filtering; smoother mobile interactions.

Notes
- 0.6.0 focuses on visual/UX unification. Earlier 0.5.3–0.5.4 introduced backend and migration improvements as listed above.

## [v0.5.5] - 2025-09-09

Summary
- Align Dashboard and Reports chart layouts, remove redundant chart, unify card heights, and fix page title/filter icon vertical alignment.

Added / Changed
- Reports UI and charts:
  - Removed "Income vs Expenses" chart on Reports to match Dashboard conventions.
  - Placed "Source Category Breakdown" next to "Expenses by Category" on desktop (two columns), stacked on mobile.
  - Moved "Balance Trend" below those two charts and set its height to md:h-[370px] for consistency.
  - Made "Expenses by Source" and "Largest Expenses" sections full width on desktop (stacked on mobile).
  - Ensured the new per-source trend components are wired consistently with Dashboard (PerSourceBalanceTrend / PerSourceExpensesTrend usage).
- Dashboard UI:
  - Made the "Balance Trend" chart full width on desktop (lg:col-span-2).
  - Unified its height with other chart cards via md:h-[370px].
- Filter icon alignment:
  - MultiCheckboxDropdown icon-only trigger adjusted by increasing button bottom padding (p-2 !pb-[4px]) to visually align with page titles.
- Minor layout polish:
  - Reports header row uses md:items-center so title and filter control are vertically centered together on desktop.

Fixed
- Vertical misalignment between page titles and filter icon on Dashboard/Reports.
- Inconsistent card heights between charts.

Notes
- These changes focus on visual and layout consistency; underlying data processing and time-range handling remain unchanged.

## [v0.5.4] - 2025-09-09

Summary
- Enhanced shared source display, improved chart visuals, dark mode compatibility, source filtering fixes, and income source cleanup utilities.

Added / Changed
- **Shared Source Display**: Enhanced display names for shared sources across all components showing format "Source Name (Owner Name)" for better identification in dropdowns and filters
- **Chart Improvements**: 
  - Enhanced `SourceCategoryBarChart` with theme-aware legend colors, improved styling, percentage tooltips, and smart data labeling
  - Fixed dark mode label color compatibility (`#d1d5db` in dark mode, `#374151` in light mode)
  - Added top 5 category filtering and enhanced color palettes with borders
- **Source Filtering**: 
  - Fixed source filtering consistency across Dashboard and Reports pages
  - Improved string comparison for source IDs and proper handling of filtered data
  - Enhanced filtered summary calculations and daily expenses processing
- **Backend Enhancements**:
  - Extended sharing controller to include owner information in source queries
  - Added string normalization for transaction updates
  - Improved source filter validation and ownership verification
- **Debug Utilities**: Added comprehensive logging for filtered transaction processing and Reports data flow analysis

Fixed
- Dark mode chart label visibility issues resolved
- Source filtering edge cases with proper string conversion
- Filtered data calculations for summaries and daily expenses
- Owner information display in shared source dropdowns

Tools
- **Income Source Cleanup**: New automated cleanup scripts (`cleanup-income-sources.js` and `.sh`) to identify and migrate incorrectly created income sources to targets, addressing source/target semantic confusion from earlier versions

## [v0.5.3] - 2025-09-09

Summary
- UI polish release featuring page title vertical centering fixes, enhanced filter icons for dark mode, improved source filtering across Dashboard and Reports, new shared data source filtering, and PWA service worker update notifications.

Added / Changed
- **Page Title Vertical Centering**: All page titles now properly vertically centered with consistent typography using `leading-tight` for display classes and `leading-none` + `min-h-[3rem]` for individual page components (Dashboard, Transactions, Reports, Settings, AddTransaction, EditTransaction, AdminTaxonomy, ShareData, EditSharing, UserManagement).
- **Enhanced Filter Icons**: Filter icons in MultiCheckboxDropdown now use proper Icon component with CSS mask-based theming for better dark mode visibility, reduced from 36px to 24px size, less prominent appearance with default variant, and improved vertical centering.
- **Source Filtering Enhancements**: 
  - Added source filter dropdowns to Dashboard and Reports pages using icon-only mode for space-efficient filtering
  - Extended sharing system to include shared data sources with proper permission handling
  - New `SourceCategoryBarChart` component for visualizing spending by category broken down by source
  - Enhanced `getUserSources` endpoint to include both owned and shared sources with source_filter respect
- **PWA Service Worker Updates**: Added comprehensive update notification system with user-friendly modal for app updates including skip waiting functionality and automatic reload.
- **Component System**: New `MultiCheckboxDropdown` component with portal-based positioning, touch-friendly scrolling, and icon-only mode support.

Fixed
- Typography consistency with `leading-tight` applied to all display CSS classes
- Filter icon visibility issues in dark themes resolved through proper CSS mask implementation
- Filter icon sizing and prominence balanced for better visual hierarchy

Performance / UX
- Source filtering with real-time chart updates
- Improved offline data caching with resource freshness tracking and transaction deduplication
- Enhanced sharing system with proper source filtering support

## [v0.5.2] - 2025-08-29

Summary
- Patch release containing UX/validation improvements, normalization of names, reporting enhancements and PWA performance tweaks.

Added / Changed
- Enhanced transaction editing and reporting features: stronger validation for income/expense types, more descriptive transaction listing, and a reusable `ChartLegend` component for consistent legends across reports.
- Admin taxonomy and Reports improvements: mobile-friendly, scrollable legends with amounts; consolidated selection behavior and recursion fixes in chart legends.
- Trim/dedupe behavior in dropdowns and UI: dropdown inputs now trim and dedupe entries; createSource/createTarget no longer run early during form edits — new entities are created only when a transaction is saved.
- Backend normalization: category/source/target names are normalized (trimmed and matched case-insensitively) to prevent trailing-space duplicates; controllers now use LOWER(TRIM) lookups.

Fixed
- Increase mobile padding for prefixed inputs (2.5rem) to avoid layout issues on small screens.
- Validation treats whitespace-only input as empty; submitted fields are sanitized to reduce accidental duplicates or invalid data.

Performance
- PWA/perf tweaks to reduce first-swipe jank on mobile:
  - `content-visibility: auto`, `contain: layout` and intrinsic-size hints for cards.
  - `scrollbar-gutter: stable both-edges` to avoid reflow on scrollbars.
  - Temporary `will-change`/translate3d warm-up on swipe containers and lazy preload of swipe engine code.


## [v0.5.1] - 2025-08-28

Summary
- Includes a realtime transaction search feature (with accent/umlaut support), mobile UI fixes for prefixed inputs, PWA performance tweaks, and several UX/validation improvements.

Added
- Realtime transaction search (debounced, accent-insensitive filtering across columns).
- `frontend/public/icons/search.svg` and updated i18n strings.
- `frontend/src/components/ChartLegend.jsx` (reusable chart legend component).

Fixed
- Increase mobile padding for prefixed inputs to 2.5rem (hotfix).
- Trim and dedupe dropdown entries; prevent creation of duplicate sources/targets on early save.
- Validation: treat whitespace-only fields as empty; sanitize submitted fields.

Performance
- Smooth first swipes on mobile without visual changes:
  - cards: `content-visibility: auto`, `contain: layout`, and intrinsic-size hints (mobile 260px, desktop 320px).
  - `scrollbar-gutter: stable both-edges` to prevent reflow.
  - Swipe warm-up: temporary `will-change`/translate3d on swipe containers for 1s.
  - Lazy preload of swipe engine chunk shortly after mount on mobile.

UX / Optimizations
- Enhanced transaction editing and reporting features:
  - EditTransaction: stronger validation rules for income/expense types.
  - Reports: added ChartLegend and refined chart layouts for better mobile display.
  - Transactions: show more descriptive info (category names, uncategorized labels).
  - UserManagement, App styles, and CustomSwitch: spacing and responsiveness improvements.
  - Modern scrollbar styling for scrollable panels.

Data / Backend
- Normalize names for category/source/target: trim and case-insensitive matching to prevent trailing-space duplicates. Backend lookups now use LOWER(TRIM).


## [v0.5.0]

(previous)






