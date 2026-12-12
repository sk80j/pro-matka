# PRO MATKA — तकनीकी आर्किटेक्चर, डेटाबेस स्कीमा एवं API दस्तावेज़ (`TECHNICAL_ARCHITECTURE_HI.md`)

> **उद्देश्य:** यह दस्तावेज़ लाइव **PRO MATKA** कोडबेस के सत्यापित टेक स्टैक, फोल्डर संरचना, सभी 23 SQLite टेबल्स, 16 इंडेक्स, समस्त REST व SSE एंडपॉइंट्स, सुरक्षा/ऑथेंटिकेशन मॉडल, बैकग्राउंड जॉब्स और सुरक्षित डेटा माइग्रेशन रणनीति का पूरा तकनीकी विवरण देता है।

---

## 1. सत्यापित टेक स्टैक व वर्ज़न (Verified Stack)

| लेयर | तकनीक / पैकेज | सत्यापित वर्ज़न (`package.json` / रनटाइम) |
|---|---|---|
| **Runtime** | Node.js / npm | `v22.23.5` / `10.9.9` (न्यूनतम अनुशंसित `Node v22+`) |
| **Language** | TypeScript | `^7.0.2` (Backend `tsx ^4.21.0` से डायरेक्ट रन) |
| **Frontend UI** | React + React DOM | `^19.0.1` |
| **Bundler** | Vite + `@vitejs/plugin-react` | `^8.3.0` + `^6.1.1` |
| **Styling** | Tailwind CSS + `@tailwindcss/vite` | `^4.3.3` |
| **Icons / Motion** | `lucide-react`, `motion` | `^0.546.0`, `^12.23.24` |
| **Backend Server** | Express | `^4.21.2` (`0.0.0.0`, `PORT \|\| 3000`, `trust proxy = 1`, `json limit = 8mb`) |
| **Database** | `better-sqlite3` (SQLite 3 WAL) | `^13.2.0` (`DATABASE_PATH \|\| ./data/app.db`) |
| **Web Push** | `web-push` | `^4.0.0` (ऑप्शनल — VAPID keys सेट होने पर सक्रिय) |
| **Build / Scripts** | `dev`, `start`, `build`, `lint` | `dev: tsx server.ts`, `start: tsx server.ts`, `build: vite build`, `lint: tsc --noEmit` |

> **नोट:** `package.json` में `@google/genai` मौजूद है, लेकिन पूरे ऐप कोड में इसका कोई इम्पोर्ट या उपयोग नहीं है।

---

## 2. प्रोजेक्ट फोल्डर संरचना (Verified Layout)

```text
/
├── server.ts                          # Express एंट्रीपॉइंट, SSR HTML इंजेक्शन, रूट गार्ड्स, शेड्यूलर बूट
├── server/
│   ├── db.ts                          # SQLite कनेक्शन, 23 टेबल्स, 16 इंडेक्स, इडेम्पोटेंट माइग्रेशन व सीड्स
│   ├── security.ts                    # scrypt पासवर्ड हैशिंग, सेशन/कुकी, CSRF, रेट लिमिटर्स, SSRF गार्ड, RBAC
│   ├── uploads.ts                     # SQLite BLOB + डिस्क मिरर अपलोड वैलिडेशन व स्टोरेज
│   ├── liveResultEvents.ts            # SSE ब्रॉडकास्टर (result_update, appearance_update)
│   ├── settlement.ts                  # रिज़ल्ट प्रिव्यू, पब्लिश, बेट सेटलमेंट, डुप्लिकेट पेआउट सुरक्षा
│   ├── resultApiPoller.ts             # DPBOSS / एक्सटर्नल रिज़ल्ट API ऑटो-पोलर व टाइमिंग सिंक
│   ├── dpbossMarketImporter.ts        # DPBOSS मेन मार्केट्स इडेम्पोटेंट बल्क इम्पोर्टर (GL-DS बाहर)
│   ├── notifications.ts               # इन-ऐप नोटिफिकेशन + Web Push + dedupe_key डिडुप्लिकेशन
│   ├── apitxt.ts                      # APITxT SMS OTP प्रोवाइडर क्लाइंट
│   └── routes/
│       ├── playerRoutes.ts            # पब्लिक + प्लेयर ऑथ, बेटिंग, वॉलेट, नोटिफिकेशन APIs
│       ├── adminRoutes.ts             # एडमिन ऑथ, यूज़र्स, पॉइंट्स, मार्केट्स, रिज़ल्ट्स, पेमेंट्स, लोगो/ब्रांडिंग
│       ├── galiDisawarAdminRoutes.ts  # GL-DS समर्पित एडमिन गेम व रिज़ल्ट मैनेजमेंट APIs
│       └── superAdminRoutes.ts        # सुपरएडमिन ओवरव्यू, टेनेंट एडमिन्स, पॉइंट आवंटन, ग्लोबल कॉन्फ़िग, DPBOSS सिंक
├── src/
│   ├── App.tsx                        # मुख्य क्लाइंट राउटर, सेशन रीस्टोर, SSE लिसनर, ब्लॉक्ड-मार्केट टोस्ट
│   ├── shared/
│   │   ├── matkaRules.ts              # 9 मेन, 5 स्टारलाइन, 3 GL-DS गेम्स के नियम व पाना/जोड़ी वैलिडेशन
│   │   └── appearanceCatalog.ts       # 11 थीम्स, 8 हेडिंग + 7 बॉडी फॉन्ट्स, 4 स्केल, 4 एसेट स्लॉट्स
│   ├── lib/
│   │   ├── appearance.ts              # क्लाइंट CSS वेरिएबल व लाइव लोगो/थीम एप्लिकेशन
│   │   └── blockedFeedback.ts         # मोबाइल लाइट वाइब्रेशन (25ms, 120ms डीबाउंस) व टोस्ट लॉजिक
│   └── components/
│       ├── AuthScreen.tsx
│       ├── PlayerLayout.tsx
│       ├── HomeView.tsx
│       ├── GameHubAndPlay.tsx
│       ├── GaliDisawarPlay.tsx
│       ├── NotificationInboxDrawer.tsx
│       ├── PlayerPages.tsx
│       ├── AdminDashboard.tsx
│       ├── AdminLogoSection.tsx
│       ├── AdminAddPointsSection.tsx
│       ├── AdminGaliDisawarSection.tsx
│       └── SuperAdminSection.tsx
├── public/sw.js                       # PWA सर्विस वर्कर (Push व deep-link क्लिक हैंडलर)
├── index.html                         # SSR टेम्पलेट (थीम CSS, फॉन्ट्स, आइकन, इनिशियल स्टेट इंजेक्शन)
├── vite.config.ts                     # Vite कॉन्फ़िग + copy-unbundled-src-assets प्लगइन
├── data/                              # प्रोडक्शन परसिस्टेंट वॉल्यूम (app.db, WAL, uploads/) — कभी न मिटाएँ
└── .env.example                       # केवल एनवायरनमेंट वेरिएबल नाम व सुरक्षित प्लेसहोल्डर
```

---

## 3. SQLite डेटाबेस आर्किटेक्चर (सभी 23 टेबल्स व 16 इंडेक्स)

- **PRAGMA कॉन्फ़िगरेशन:** `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`।
- **इडेम्पोटेंट माइग्रेशन:** सर्वर स्टार्टअप पर `db.ts` सभी `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, तथा आवश्यक `ALTER TABLE ... ADD COLUMN` को सुरक्षित रूप से चलाता है। कोई डिस्ट्रक्टिव ड्रॉप नहीं होता।

### 3.1 सभी 23 टेबल्स का विवरण

| # | टेबल नाम | मुख्य कॉलम व कंस्ट्रेंट्स | भूमिका |
|---|---|---|---|
| 1 | `users` | `id`, `name`, `mobile UNIQUE`, `password_hash`, `balance_points CHECK(>=0)`, `held_points`, `status`, `bank_*`, `upi_id`, `preferred_theme`, `admin_id`, `referral_code_used`, `created_at` | प्लेयर अकाउंट्स, वॉलेट, टेनेंट मैपिंग |
| 2 | `admin_users` | `id`, `name`, `mobile UNIQUE`, `password_hash`, `role` (`SUPERADMIN\|OWNER\|ADMIN\|FINANCE\|SUPPORT`), `permissions_json`, `is_active`, `referral_code UNIQUE`, `allocated_points`, `used_points`, `min_bet_points`, `max_bet_points` | एडमिन/स्टाफ अकाउंट्स व टेनेंट पॉइंट कोटा |
| 3 | `sessions` | `id`, `token_hash UNIQUE`, `subject_type` (`USER\|ADMIN`), `subject_id`, `expires_at`, `created_at` | SHA-256 हैश्ड सर्वर-साइड सेशंस |
| 4 | `otp_codes` | `id`, `mobile`, `purpose`, `code_hash`, `attempts`, `consumed`, `verified_at`, `verified_token_hash`, `verified_expires_at`, `provider_request_id`, `ip_address`, `expires_at` | सैल्टेड scrypt OTP व सिंगल-यूज़ वेरिफिकेशन टोकन |
| 5 | `app_settings` | `key PK`, `value_json`, `updated_by`, `updated_at` | ग्लोबल कॉन्फ़िग, थीम, UPI, नोटिस, नोटिफिकेशन व DPBOSS सिंक सेटिंग्स |
| 6 | `branding_assets` | `slot PK`, `filename`, `mime_type`, `byte_size`, `sha256`, `data BLOB`, `updated_by_admin_id`, `updated_by`, `updated_at` | परमानेंट लोगो/आइकन/बैनर स्टोरेज |
| 7 | `game_rates` | `rate_key PK`, `label`, `label_hi`, `base_points`, `payout_points`, `is_enabled` | सभी गेम प्रकारों के पेआउट रेट्स |
| 8 | `markets` | `id`, `code UNIQUE`, `name`, `is_starline`, `is_gali_disawar`, `open_time`, `close_time`, `open_result_time`, `result_time`, `lock_minutes_before`, `is_enabled`, `dpboss_source_name`, `timing_source`, `timing_synced_at`, `sort_order` | मेन, स्टारलाइन और GL-DS मार्केट्स |
| 9 | `market_results` | `id`, `market_id`, `result_date`, `open_pana`, `open_digit`, `close_pana`, `close_digit`, `jodi`, `status` (`DRAFT\|SCHEDULED\|PUBLISHED`), `scheduled_publish_at`, `published_by`, `published_at`, `settlement_summary_json`, `UNIQUE(market_id, result_date)` | दैनिक मार्केट रिज़ल्ट व सेटलमेंट सारांश |
| 10 | `bet_submissions` | `id`, `idempotency_key UNIQUE`, `reference_id UNIQUE`, `user_id`, `market_id`, `total_points`, `response_json` | बेटिंग इडेम्पोटेंसी गार्ड |
| 11 | `bets` | `id`, `reference_id UNIQUE`, `submission_id`, `user_id`, `market_id`, `bet_date`, `session`, `game_type`, `selection`, `points`, `rate_base_snapshot`, `rate_payout_snapshot`, `potential_payout`, `win_points`, `status` (`PENDING\|WON\|LOST\|CORRECTED`) | प्लेयर बेट्स (रेट स्नैपशॉट सहित) |
| 12 | `bet_corrections` | `id`, `bet_id`, `admin_id`, `old_selection`, `new_selection`, `old_points`, `new_points`, `reason`, `created_at` | इम्यूटेबल बेट करेक्शन ऑडिट |
| 13 | `deposits` | `id`, `user_id`, `amount`, `provider` (`MANUAL_UPI`), `utr_number`, `screenshot_filename`, `status` (`PENDING_REVIEW\|COMPLETED\|DECLINED`), `reviewed_by`, `reviewed_at`, `review_note` | मैनुअल UPI डिपॉज़िट रिक्वेस्ट्स |
| 14 | `withdrawals` | `id`, `user_id`, `amount`, `bank_snapshot_json`, `status` (`PENDING\|APPROVED\|DECLINED`), `payout_reference`, `reviewed_by`, `reviewed_at`, `review_note` | विड्रॉल रिक्वेस्ट व पेआउट लॉग |
| 15 | `ledger_entries` | `id`, `user_id`, `entry_type`, `amount`, `balance_before`, `balance_after`, `reference_id`, `description`, `created_at` | पूर्ण वित्तीय पासबुक लेज़र |
| 16 | `audit_logs` | `id`, `actor_type` (`ADMIN\|SYSTEM\|USER`), `actor_id`, `action`, `target_type`, `target_id`, `details_json`, `ip_address`, `created_at` | सभी संवेदनशील क्रियाओं का ऑडिट लॉग |
| 17 | `push_subscriptions` | `id`, `user_id`, `endpoint UNIQUE`, `p256dh`, `auth`, `is_active`, `last_error`, `updated_at` | ब्राउज़र Web Push सब्सक्रिप्शन |
| 18 | `user_notification_preferences` | `user_id PK`, `market_open_enabled`, `result_published_enabled`, `permission_state`, `prompt_dismissed_at` | प्रति-यूज़र नोटिफिकेशन प्राथमिकताएँ |
| 19 | `notification_events` | `id`, `dedupe_key UNIQUE`, `event_type` (`MARKET_OPEN\|RESULT_PUBLISHED`), `market_id`, `title`, `body`, `payload_json`, `delivery_status` | डिडुप्लिकेटेड नोटिफिकेशन इवेंट्स |
| 20 | `user_notifications` | `id`, `user_id`, `event_id`, `title`, `body`, `payload_json`, `is_read`, `read_at`, `created_at` | यूज़र इन-ऐप नोटिफिकेशन इनबॉक्स |
| 21 | `gali_result_history` | `id`, `market_id`, `result_date`, `action_type` (`SET_PENDING\|PUBLISH\|CORRECTION`), `previous_result`, `new_result`, `admin_id`, `admin_name`, `note`, `created_at` | इम्यूटेबल GL-DS रिज़ल्ट व करेक्शन ऑडिट |
| 22 | `admin_point_allocations` | `id`, `admin_id`, `superadmin_id`, `points`, `allocation_type`, `note`, `created_at` | सुपरएडमिन -> टेनेंट एडमिन पॉइंट आवंटन लेज़र |
| 23 | `admin_user_point_credits` | `id`, `idempotency_key UNIQUE`, `user_id`, `admin_id`, `admin_name`, `points`, `note`, `balance_before`, `balance_after`, `created_at` | एडमिन -> यूज़र इडेम्पोटेंट पॉइंट क्रेडिट लेज़र |

### 3.2 महत्वपूर्ण यूनिक व परफॉरमेंस इंडेक्स (16 कुल)

- **वित्तीय सुरक्षा के 2 क्रिटिकल पार्शियल यूनिक इंडेक्स:**
  - `idx_deposits_unique_active_utr`: सक्रिय (गैर-`DECLINED`) डिपॉज़िट्स में डुप्लिकेट `utr_number` को डेटाबेस स्तर पर ब्लॉक करता है।
  - `idx_ledger_unique_win_credit`: `(reference_id, entry_type) WHERE entry_type = 'BET_WIN_CREDIT'` — एक बेट के लिए दो बार जीत क्रेडिट असंभव बनाता है।
- अन्य इंडेक्स: `sessions(token_hash)`, `bets(user_id, created_at)`, `bets(market_id, bet_date, status)`, `ledger_entries(user_id, created_at)`, `deposits(user_id, status)`, `withdrawals(user_id, status)`, `audit_logs(created_at)`, `user_notifications(user_id, is_read)`, `gali_result_history(market_id, result_date)`, `admin_user_point_credits(user_id, created_at)` आदि।

### 3.3 सत्यापित रीबिल्ड बग चेतावनी (Verified Fresh-DB Migration Defect)

- **स्रोत स्थान:** मौजूदा लाइव कोडबेस में `server/db.ts` (लाइन 383–398)।
- **समस्या:** एकदम नए खाली SQLite डेटाबेस पर स्टार्ट करते समय `initDatabase()` लाइन 384 पर `timing_source` कॉलम जोड़कर तुरंत लाइन 386 पर `UPDATE markets SET timing_source = 'DPBOSS', timing_synced_at = ...` चलाता है, जबकि `timing_synced_at` कॉलम लाइन 397 पर जोड़ा जाता है — इससे नए खाली DB पर `SqliteError: no such column: timing_synced_at` एरर आता है।
- **रीबिल्ड में अनिवार्य सुधार:** नए रीबिल्ड में `timing_synced_at` को `CREATE TABLE IF NOT EXISTS markets` में सीधे शामिल करें या `ALTER TABLE markets ADD COLUMN timing_synced_at TEXT` को `UPDATE markets` बैकफ़िल से **पहले** चलाएँ। *(लाइव ऐप की सुरक्षा हेतु इस डॉक्यूमेंटेशन सत्र में लाइव `server/db.ts` को नहीं बदला गया है।)*

---

## 4. संपूर्ण REST एवं SSE API कैटलॉग

### 4.1 पब्लिक व सिस्टम रूट्स (`server.ts`, `playerRoutes.ts`)

| मेथड | पाथ | विवरण |
|---|---|---|
| `GET` | `/api/health` | हेल्थ चेक (DB कनेक्टिविटी व स्टेटस) |
| `GET` | `/sw.js`, `/manifest.webmanifest` | PWA सर्विस वर्कर और डायनामिक मैनिफेस्ट |
| `GET` | `/api/config/public` | ब्रांडिंग, थीम, नोटिस, सपोर्ट लिंक, ग्लोबल लिमिट्स, UPI सक्रियता |
| `GET` | `/api/referral/:code` | रेफरल कोड वैलिडेशन |
| `GET` | `/api/branding/asset/:slot` | SQLite BLOB/डिस्क से ब्रांडिंग इमेज (`ETag`/`Cache-Control` सहित) |
| `GET` | `/api/payment/qr-image` | सक्रिय UPI QR इमेज |
| `GET` | `/api/markets?type=all\|main\|starline\|gali` | मार्केट लिस्ट + लाइव टाइमिंग/लॉकआउट स्टेटस + आज का रिज़ल्ट |
| `GET` | `/api/results/stream` | SSE स्ट्रीम (`result_update`, `appearance_update`) |
| `GET` | `/api/rates` | सभी सक्षम गेम रेट्स |

### 4.2 प्लेयर ऑथ, बेटिंग, वॉलेट व नोटिफिकेशन (`playerRoutes.ts`)

| मेथड | पाथ | ऑथ / सुरक्षा नोट | विवरण |
|---|---|---|---|
| `POST` | `/api/auth/otp/send` | Rate limited (60s cooldown, 5/hr) | `REGISTER` या `RESET_PASSWORD` के लिए APITxT SMS OTP भेजता है |
| `POST` | `/api/auth/otp/verify` | Rate limited (max 5 attempts) | OTP सत्यापित कर 10-मिनट वैध सिंगल-यूज़ `verificationToken` देता है |
| `POST` | `/api/auth/register` | OTP `verificationToken` अनिवार्य | नया यूज़र बनाता है व ऑप्शनल रेफरल से टेनेंट `admin_id` लिंक करता है |
| `POST` | `/api/auth/password-reset` | OTP `verificationToken` अनिवार्य | पासवर्ड बदलता है व पुराने सभी यूज़र सेशन रद्द करता है |
| `POST` | `/api/auth/reset-password` | **Legacy Endpoint (403)** | जानबूझकर `403` लौटाता है और सपोर्ट/OTP फ्लो पर निर्देशित करता है *(सक्रिय रीसेट `/api/auth/password-reset` है)* |
| `POST` | `/api/auth/login` | Rate limited, Unified role-aware | पहले `admin_users` चेक करता है; एडमिन पर एडमिन कुकी (व पेयर्ड यूज़र कुकी), सामान्य यूज़र पर केवल प्लेयर कुकी (पुरानी एडमिन कुकी साफ़) |
| `GET` | `/api/auth/me` | Player Session | वर्तमान यूज़र + वॉलेट + रोल/एडमिन लिंक पात्रता |
| `PATCH` | `/api/auth/profile` | Player Session + CSRF | नाम अपडेट; थीम फ़ील्ड भेजने पर `403` |
| `POST` | `/api/auth/logout` | Player Session | सेशन रद्द व कुकी क्लियर |
| `POST` | `/api/bets/place` | Player Session + CSRF + Idempotency | Main/Starline बेट्स; GL-DS मार्केट्स को अस्वीकार करता है |
| `POST` | `/api/gali-disawar/bets/place` | Player Session + CSRF + Idempotency | केवल GL-DS बेट्स (`GALI_LEFT_DIGIT`/`RIGHT` min ₹50, `GALI_JODI` min ₹10) |
| `GET` | `/api/bets/my`, `/api/bets/winnings` | Player Session | बेट हिस्ट्री और विनिंग हिस्ट्री |
| `GET` | `/api/wallet/summary`, `/api/wallet/passbook` | Player Session | बैलेंस, हेल्ड पॉइंट्स, डिपॉज़िट/विड्रॉल/क्रेडिट हिस्ट्री, पासबुक |
| `PUT` | `/api/wallet/bank` | Player Session + CSRF | बैंक व UPI विवरण सेव |
| `POST` | `/api/wallet/deposit/initiate` | Player Session + CSRF | मैनुअल UPI + UTR + स्क्रीनशॉट सबमिट (`PENDING_REVIEW`, डुप्लिकेट UTR -> `409`) |
| `GET` | `/api/wallet/deposits/:id/screenshot` | Owner-scoped Player Session | स्वयं के डिपॉज़िट का स्क्रीनशॉट |
| `POST` | `/api/wallet/withdraw` | Player Session + CSRF | `balance_points` से `held_points` में एटॉमिक होल्ड |
| `GET/PUT/POST` | `/api/notifications/*` | Player Session | `vapid-public-key`, लिस्ट, `preferences`, `subscribe`, `unsubscribe`, `mark-read` |

### 4.3 एडमिन APIs (`/api/admin/*` — `adminRoutes.ts`)

- **ऑथ व बूटस्ट्रैप:** `GET /status`, `POST /bootstrap` (वन-टाइम एटॉमिक Owner क्लेम; `ADMIN_OWNER_PASSCODE` सेट होने पर डिसेबल), `POST /login`, `GET /me`, `POST /logout`।
- **डैशबोर्ड व वर्कस्पेस:** `GET /dashboard`, `GET /my-settings`, `PUT /my-settings`, `GET /bet-summary`।
- **यूज़र व पॉइंट्स:** `GET /users`, `GET /users/:id`, `POST /users/:id/block`, `POST /users/:id/reset-password` (SUPPORT के लिए ब्लॉक), `POST /users/:id/adjust-balance` (टेनेंट-स्कोप्ड + पॉइंट कोटा चेक), `GET /point-credits`, `POST /users/:id/add-points` (इडेम्पोटेंट, अधिकतम 10,000,000 पॉइंट्स, ऑप्शनल नोट ≤200 अक्षर)।
- **मार्केट्स, रेट्स, बेट्स व रिज़ल्ट्स:** `GET/POST/PUT /markets`, `GET/PUT /rates`, `GET /bets`, `POST /bets/:id/correct`, `GET/POST /results`, `GET /results/:id/preview`, `POST /results/:id/publish` (`confirmed: true` अनिवार्य)।
- **पेमेंट्स:** `GET /withdrawals`, `POST /withdrawals/:id/decision`, `GET/PUT /upi-config` (`PUT` केवल SuperAdmin), `GET /deposits`, `GET /deposits/:id/screenshot`, `POST /deposits/:id/decision` (एटॉमिक स्टेटस ट्रांज़िशन + टेनेंट पॉइंट कोटा)।
- **ब्रांडिंग, लोगो, नोटिफिकेशन, सेटिंग्स व ऑडिट:** `GET/PUT /settings`, `GET/PUT /appearance` (`restorePreviousTheme`, `resetToDefaults`), `GET/PUT /logo` (`syncAllIcons`, `revertToDefault` + लाइव SSE), `GET /notifications`, `PUT /notifications/settings`, `GET/POST/PATCH /staff` (SuperAdmin-only), `GET /audit-logs`, `GET /export?type=bets|users|ledger|withdrawals` (CSV फॉर्मूला-इंजेक्शन एस्केप्ड)।

### 4.4 GL-DS समर्पित एडमिन APIs (`/api/admin/gali-disawar/*` — `galiDisawarAdminRoutes.ts`)

- `GET /overview` — सभी GL-DS गेम्स, आज के रिज़ल्ट, बेट समरी व ऑडिट हिस्ट्री।
- `POST /games`, `PATCH /games/:id` — GL-DS गेम जोड़ना, नाम/ओपन-क्लोज़ टाइम/स्टेटस अपडेट करना।
- `POST /results/preview` — सेटलमेंट प्रिव्यू।
- `POST /results` — `confirmed: true` अनिवार्य; `PENDING` व `PUBLISHED` सपोर्ट; `gali_result_history` में `SET_PENDING|PUBLISH|CORRECTION` ऑडिट रिकॉर्ड; ऑटो सेटलमेंट + SSE + नोटिफिकेशन।

### 4.5 सुपरएडमिन APIs (`/api/superadmin/*` — `superAdminRoutes.ts`, सभी `requireSuperAdmin`)

- `GET /overview`, `GET/POST/PATCH /admins`, `POST /admins/:id/allocate-points`, `POST /admins/:id/reset-password`, `GET /allocations`।
- `GET/PUT /config` — ग्लोबल बेट लिमिट्स, लॉक मिनट्स, फीचर फ्लैग्स (`depositsEnabled`, `withdrawalsEnabled`), DPBOSS सिंक URL/इंटरवल/सक्रियता।
- `POST /result-sync/trigger` — मैनुअल DPBOSS रिज़ल्ट व टाइमिंग सिंक।
- `POST /dpboss/import-main-markets` — इडेम्पोटेंट DPBOSS मेन मार्केट्स बल्क इम्पोर्टर (GL-DS व Starline को बाहर रखता है, नाम नॉर्मलाइज़ कर डुप्लिकेट रोकता है)।

---

## 5. सुरक्षा आर्किटेक्चर (Security & Isolation Model)

1. **पासवर्ड व OTP हैशिंग:** `crypto.scryptSync` + रैंडम सैल्ट + `crypto.timingSafeEqual` तुलना।
2. **सेशन स्टोरेज:** 256-बिट रैंडम टोकन क्लाइंट को `HttpOnly`, `SameSite=Lax` कुकी (`pm_player_session` 7 दिन, `pm_admin_session` 24 घंटे) या इन-मेमोरी Bearer के रूप में मिलता है; DB में केवल उसका `SHA-256` हैश रहता है।
3. **CSRF सुरक्षा:** कुकी-आधारित स्टेट-चेंजिंग रिक्वेस्ट्स (`POST`/`PUT`/`PATCH`/`DELETE`) के लिए `X-Requested-With: XMLHttpRequest` हेडर या सेम-होस्ट `Origin` अनिवार्य है।
4. **पेज-लेवल गार्ड (`server.ts`):** `GET /admin` व `GET /superadmin` पर ब्राउज़र सीधे URL डालने पर भी सर्वर सेशन व रोल जाँचता है।
5. **रेट लिमिटिंग:** Auth, OTP send/verify, Betting, और Admin Login पर इन-मेमोरी स्लाइडिंग-विंडो रेट लिमिटर्स।
6. **SSRF सुरक्षा:** रिज़ल्ट API पोलर व Web Push एंडपॉइंट्स पर प्राइवेट/लोकलहोस्ट/लिंक-लोकल IP ब्लॉक किए जाते हैं।
7. **CSV इंजेक्शन सुरक्षा:** एक्सपोर्ट किए गए CSV में `=`, `+`, `-`, `@` से शुरू होने वाले मानों को सुरक्षित एस्केप किया जाता है।

---

## 6. बैकग्राउंड जॉब्स व थर्ड-पार्टी इंटीग्रेशन

| जॉब / इंटीग्रेशन | फ़ाइल | व्यवहार |
|---|---|---|
| **DPBOSS रिज़ल्ट व टाइमिंग पोलर** | `server/resultApiPoller.ts` | निर्धारित इंटरवल पर DPBOSS / एक्सटर्नल रिज़ल्ट एंडपॉइंट से टाइमिंग व रिज़ल्ट सिंक करता है, मार्केट मैप करता है और ऑटो-सेटलमेंट/SSE ट्रिगर करता है। |
| **शेड्यूल्ड रिज़ल्ट पब्लिशर** | `server/settlement.ts` / `server.ts` | `SCHEDULED` स्टेटस वाले रिज़ल्ट्स को `scheduled_publish_at` समय आने पर ऑटो-पब्लिश करता है। |
| **मार्केट ओपन नोटिफिकेशन जॉब** | `server/notifications.ts` | मार्केट खुलने पर `dedupe_key` के साथ एक बार ही इन-ऐप व Web Push अलर्ट भेजता है। |
| **APITxT SMS OTP** | `server/apitxt.ts` | `APITXT_API_KEY`, `APITXT_TEMPLATE_ID`, `APITXT_SENDER_ID` सेट होने पर लाइव SMS भेजता है; न होने पर सेफ फेल/एरर रिपोर्ट करता है। |
| **Web Push (VAPID)** | `server/notifications.ts` | `VAPID_PUBLIC_KEY` व `VAPID_PRIVATE_KEY` सेट होने पर ही सक्रिय; 404/410 सब्सक्रिप्शन स्वतः निष्क्रिय होते हैं। |

---

## 7. सुरक्षित व रिवर्सिबल प्रोडक्शन डेटा माइग्रेशन रणनीति

भविष्य में नए सर्वर या रीबिल्ड में लाइव डेटा ले जाते समय:
1. **कभी भी लाइव `./data/app.db` को सीधे ओवरराइट या रीसेट न करें।**
2. **हॉट SQLite बैकअप:** SQLite Online Backup API (`.backup` या `better-sqlite3` `.backup()`) का उपयोग करें ताकि WAL फ़ाइल (`app.db-wal`) के सभी कमिटेड ट्रांज़ैक्शन सुरक्षित रूप से एक कंसिस्टेंट फ़ाइल में कैप्चर हों।
3. **अपलोड्स बैकअप:** `./data/uploads/` को टार आर्काइव (`tar -czf`) के रूप में बैकअप लें (हालाँकि ब्रांडिंग एसेट्स `branding_assets` BLOB में भी सुरक्षित हैं, डिपॉज़िट स्क्रीनशॉट्स `./data/uploads/` में रहते हैं)।
4. **इंटीग्रिटी जाँच:** नए एनवायरनमेंट में कॉपी के बाद `PRAGMA integrity_check;` और `PRAGMA foreign_key_check;` चलाएँ।
5. **रिवर्सिबिलिटी:** नया बिल्ड चालू करने से पहले पुराने `app.db` व `uploads` का टाइमस्टैम्प्ड स्नैपशॉट रखें; किसी भी समस्या पर पुराने वर्ज़न + स्नैपशॉट पर तुरंत रोलबैक करें।
