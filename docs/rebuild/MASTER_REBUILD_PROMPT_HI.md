# PRO MATKA — मास्टर रीबिल्ड प्रॉम्प्ट (`MASTER_REBUILD_PROMPT_HI.md`)

> **उपयोग कैसे करें:** भविष्य में जब भी आपको **PRO MATKA** को नए सिरे से या नए रिपॉज़िटरी में दोबारा बनवाना हो, तो नीचे `--- PROMPT START ---` से `--- PROMPT END ---` तक का पूरा प्रॉम्प्ट कॉपी करें और साथ में `/docs/rebuild/` फ़ोल्डर के बाकी दस्तावेज़ (`APP_SPEC_HI.md`, `TECHNICAL_ARCHITECTURE_HI.md`, `ADMIN_GUIDE_HI.md`, `BUILD_DEPLOY_HI.md`, `TEST_PLAN_HI.md`) संदर्भ के रूप में दें।

--- PROMPT START ---

मुझे **PRO MATKA** नाम का एक पूर्ण, प्रोडक्शन-ग्रेड, मोबाइल-फर्स्ट फुल-स्टैक वेब एवं PWA एप्लिकेशन बनाना है। नीचे दिए गए हर आर्किटेक्चरल, सिक्योरिटी, प्रोडक्ट, गेम-लॉजिक, एडमिन और UI नियम का अक्षरशः पालन करो। किसी भी चीज़ को मॉक या अधूरा मत छोड़ो और कोई भी हार्डकोडेड सीक्रेट/पासवर्ड/API कुंजी कोड में मत लिखो।

## 1. तकनीकी स्टैक और होस्टिंग आर्किटेक्चर

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 (`@tailwindcss/vite`) + `lucide-react` + `motion`।
- **Backend:** Express + TypeScript (`tsx server.ts`), पोर्ट `process.env.PORT || 3000` (`0.0.0.0`), `trust proxy = 1`, `express.json({ limit: '8mb' })`।
- **Database:** `better-sqlite3` (`process.env.DATABASE_PATH || './data/app.db'`) के साथ `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`। स्टार्टअप पर इडेम्पोटेंट स्कीमा माइग्रेशन व सीडिंग।
- **SSR HTML इंजेक्शन (`server.ts`):** हर HTML अनुरोध पर `index.html` में सक्रिय थीम CSS वेरिएबल्स, Google Fonts लिंक, कस्टम favicon/apple-touch-icon (`?v=<sha256>`), `window.__PRO_MATKA_INITIAL_APPEARANCE__`, और `Cache-Control: no-store` इंजेक्ट करो।
- **PWA व रियल-टाइम:** `/sw.js` (Web Push + क्लिक पर `PRO_MATKA_NOTIFICATION_NAVIGATE` डीप-लिंक), डायनामिक `/manifest.webmanifest`, और `GET /api/results/stream` (SSE: `result_update` और `appearance_update`)।

## 2. डेटाबेस स्कीमा (सभी 23 SQLite टेबल्स व क्रिटिकल इंडेक्स)

निम्न सभी 23 टेबल्स बनाओ:
`users` (सहित `balance_points CHECK(>=0)`, `held_points`, `admin_id`, `referral_code_used`, `preferred_theme`), `admin_users` (सहित `role`, `permissions_json`, `referral_code UNIQUE`, `allocated_points`, `used_points`, `min_bet_points`, `max_bet_points`), `sessions` (`token_hash UNIQUE`, `subject_type` `USER|ADMIN`), `otp_codes` (सैल्टेड scrypt हैश + सिंगल-यूज़ वेरिफिकेशन टोकन), `app_settings`, `branding_assets` (`slot PK`, `data BLOB`, `sha256`), `game_rates`, `markets` (`is_starline`, `is_gali_disawar`, `open_time`, `close_time`, `open_result_time`, `result_time`, `lock_minutes_before`, `dpboss_source_name`, `timing_source`, `timing_synced_at`), `market_results` (`UNIQUE(market_id, result_date)`), `bet_submissions` (`idempotency_key UNIQUE`, `reference_id UNIQUE`), `bets` (`reference_id UNIQUE`, रेट स्नैपशॉट्स सहित), `bet_corrections`, `deposits` (`provider='MANUAL_UPI'`, `utr_number`, `screenshot_filename`, `status` `PENDING_REVIEW|COMPLETED|DECLINED`), `withdrawals` (`PENDING|APPROVED|DECLINED`, `payout_reference`), `ledger_entries`, `audit_logs`, `push_subscriptions`, `user_notification_preferences`, `notification_events` (`dedupe_key UNIQUE`), `user_notifications`, `gali_result_history` (इम्यूटेबल ऑडिट), `admin_point_allocations`, और `admin_user_point_credits` (`idempotency_key UNIQUE`, `note`)।

दो अनिवार्य पार्शियल यूनिक इंडेक्स बनाओ:
1. `idx_deposits_unique_active_utr`: सक्रिय (गैर-`DECLINED`) डिपॉज़िट्स में डुप्लिकेट UTR रोकता है।
2. `idx_ledger_unique_win_credit`: `(reference_id, entry_type) WHERE entry_type = 'BET_WIN_CREDIT'` — डुप्लिकेट जीत पेआउट रोकता है।

> **माइग्रेशन क्रम सावधानी:** `markets` टेबल की `CREATE TABLE` परिभाषा या शुरुआती `ALTER TABLE` में `timing_synced_at` कॉलम को किसी भी `UPDATE markets` बैकफ़िल क्वेरी से **पहले** सुनिश्चित करो ताकि एकदम नए खाली SQLite DB पर बूट 100% सफल हो।

## 3. ऑथेंटिकेशन, रोल-बेस्ड एक्सेस (RBAC) और सुरक्षा नियम

- **पासवर्ड/OTP:** सैल्टेड `crypto.scryptSync` + `crypto.timingSafeEqual`। सेशन टोकन 256-बिट रैंडम हों और DB में केवल `SHA-256` हैश स्टोर हो। `HttpOnly` कुकीज़: `pm_player_session` (7 दिन) व `pm_admin_session` (24 घंटे)। कुकी-बेस्ड म्यूटेशन पर CSRF (`X-Requested-With: XMLHttpRequest` या सेम-होस्ट `Origin`) और सभी संवेदनशील रूट्स पर रेट लिमिटिंग लगाओ।
- **लॉगिन पेज नियम (अनिवार्य):**
  - लॉगिन पेज (`AuthScreen`) पर **Admin Panel बटन बिल्कुल न हो**।
  - Admin/SuperAdmin लिंक केवल लॉगिन के बाद, जब यूज़र का रोल `admin` या `superadmin` हो, तभी टॉप बार में दिखे। सामान्य `user` को यह कभी न दिखे।
  - `GET /admin` व `GET /superadmin` पर सर्वर-साइड सेशन व रोल जाँच लगाओ (अनऑथेंटिकेटेड -> `302 /`, नॉन-सुपरएडमिन पर `/superadmin` -> `302 /admin`)। सभी `/api/admin/*` और `/api/superadmin/*` पर भी सख्त बैकएंड RBAC लगाओ।
- **5 रोल्स × 12 परमिशंस:**
  - `SUPERADMIN` / `OWNER` (सभी 12 परमिशंस, ग्लोबल एक्सेस), `ADMIN` (टेनेंट-आइसोलेटेड: केवल `users.admin_id = admin.id` और आवंटित `allocated_points - used_points` कोटा के भीतर ही क्रेडिट/डिपॉज़िट अप्रूवल; 7 परमिशंस + `APP_LOGO` व `GALI_DISAWAR`), `FINANCE` (5 परमिशंस), `SUPPORT` (3 परमिशंस + **हार्डकोडेड `SUPPORT_FORBIDDEN_PERMISSIONS` सीलिंग** जो `adjust_balances`, `manage_rates`, `manage_results`, `manage_payments`, `manage_settings`, `manage_staff` और यूज़र पासवर्ड रीसेट को ब्लॉक करती है)।
- **APITxT SMS OTP:** `POST /api/auth/otp/send` (60s कूलडाउन, 5/घंटा), `POST /api/auth/otp/verify` (अधिकतम 5 प्रयास, 10m सिंगल-यूज़ टोकन), `POST /api/auth/register` (`?ref=` रेफरल सपोर्ट), `POST /api/auth/password-reset` (सभी पुराने सेशन रद्द)।
- **फर्स्ट-रन ओनर बूटस्ट्रैप:** `ADMIN_OWNER_PASSCODE` न होने पर वन-टाइम एटॉमिक `POST /api/admin/bootstrap`; होने पर सर्वर स्टार्टअप सीड और बूटस्ट्रैप बंद।

## 4. गेम नियम, मार्केट टाइमिंग, लॉकआउट और हैप्टिक फीडबैक

- **Main Markets (9 गेम्स):** `SINGLE_DIGIT`, `JODI_DIGIT` (Open-only), `SINGLE_PANA` (120 वैध), `DOUBLE_PANA` (90 वैध), `TRIPLE_PANA` (10 वैध), `HALF_SANGAM` (Open-only), `FULL_SANGAM` (Open-only), `SP_DP_TP`, `PANNA_FAMILY`।
- **Starline Markets (5 गेम्स, केवल `OPEN` सेशन):** `SINGLE_DIGIT`, `SINGLE_PANA`, `DOUBLE_PANA`, `TRIPLE_PANA`, `SP_DP_TP`।
- **Gali Disawar (GL-DS) — सख्त नियम (केवल 3 बेट प्रकार):**
  - `GALI_LEFT_DIGIT` (9x, **न्यूनतम ₹50**), `GALI_RIGHT_DIGIT` (9x, **न्यूनतम ₹50**), `GALI_JODI` (`JODI_DIGIT` रेट, **न्यूनतम ₹10**)।
  - समर्पित एंडपॉइंट `POST /api/gali-disawar/bets/place` (मेन `/api/bets/place` पर GL-DS अस्वीकार)।
- **टाइमिंग और बैकएंड लॉकआउट:**
  - **GL-DS:** जब तक एडमिन `open_time` और `close_time` दोनों सेव न करे, मार्केट **`Timing not set`** दिखाए, शुरू न हो और बैकएंड पर सभी बेट्स रिजेक्ट हों। दोनों समय सेव होने के बाद ही (ओवरनाइट विंडो सहित) शेड्यूल चले।
  - **DPBOSS-कनेक्टेड मार्केट्स (Main/Starline):** DPBOSS कनेक्शन से टाइमिंग लें। यदि DPBOSS टाइमिंग उपलब्ध न हो या सिंक फेल हो, तो मार्केट को ओपन न मानें — **`Timing unavailable.`** दिखाएँ और बैकएंड बेट्स रिजेक्ट करें।
  - Open result आते ही `OPEN` सेशन (व Jodi/Sangam) बंद हों; Close/Final result आते ही सभी सेशंस बंद हों। लॉक/रिज़ल्ट के बाद बैकएंड API भी बेट्स सख्ती से रिजेक्ट करे।
- **बंद मार्केट पर टैप फीडबैक:** बंद/लॉक्ड/बिना-टाइमिंग मार्केट पर टैप करने पर सपोर्टेड मोबाइल ब्राउज़र पर `navigator.vibrate(25)` **केवल एक बार हल्का** चले (डेस्कटॉप पर बिना एरर के शांत नो-ऑप), और कारण के अनुसार सटीक हाइलाइटेड संदेश (**“Market Closed”**, **“Timing Not Set”**, **“Timing Unavailable”**, **“Betting Closed”**) संक्षेप में दिखे।

## 5. मुख्य प्लेयर और एडमिन फीचर्स

- **लाइव मार्केट सर्च (`HomeView`):** मेन मार्केट लिस्ट के ऊपर केस-इनसेंसिटिव, एक्स्ट्रा-स्पेस-नॉर्मलाइज़्ड सर्च; टाइप करते ही फ़िल्टर; मार्केट कार्ड में मैच टेक्स्ट हाइलाइट; कोई मैच न मिलने पर **"No markets found"** + Clear बटन।
- **DPBOSS मेन मार्केट्स बल्क इम्पोर्ट:** `POST /api/superadmin/dpboss/import-main-markets` इडेम्पोटेंट हो, GL-DS व Starline को न जोड़े, नाम नॉर्मलाइज़ कर डुप्लिकेट रोके, और जिन मार्केट्स की टाइमिंग न मिले उनकी अलग रिपोर्ट दे (खुद से नकली टाइमिंग न बनाए)।
- **वॉलेट व पेमेंट्स:** मैनुअल UPI/QR + UTR + स्क्रीनशॉट डिपॉज़िट (`PENDING_REVIEW`, डुप्लिकेट UTR -> `409`), एटॉमिक एडमिन अप्रूवल; विड्रॉल में `held_points` रिज़र्व और डिक्लाइन पर रिलीज़; पूरा पासबुक लेज़र; हर बेट व एडमिन क्रेडिट में `idempotencyKey` अनिवार्य।
- **एडमिन Add User Points:** एडमिन यूज़र सर्च कर पॉइंट्स व ऑप्शनल नोट (≤200 अक्षर) जोड़ सके; सेव से पहले कन्फर्मेशन मोडल; `idempotencyKey` से डबल-क्रेडिट रोकथाम; यूज़र को Wallet -> History में अपडेटेड बैलेंस व क्रेडिट रिकॉर्ड दिखे।
- **एडमिन GL-DS प्रबंधन (`/api/admin/gali-disawar/*`):** गेम जोड़ना/एडिट/इनेबल-डिसेबल व शेड्यूल सेट करना; `Pending/Loading` से फाइनल 2-अंकीय रिज़ल्ट पब्लिश/करेक्ट करना; सेव से पहले प्रिव्यू व कन्फर्मेशन; पुराने रिज़ल्ट डिलीट न करना बल्कि `gali_result_history` में पूरा ऑडिट (गेम, तारीख, मान, एडमिन, समय) रखना।
- **एडमिन से परमानेंट लोगो अपलोड (`GET/PUT /api/admin/logo`):** MIME व साइज वैलिडेशन (फेल होने पर पुराना लोगो सुरक्षित); SQLite `branding_assets` BLOB + डिस्क मिरर + `?v=<sha256>` कैश-बस्टिंग; `appearance_update` SSE से सभी ऑनलाइन यूज़र्स पर लाइव अपडेट और रीओपन/PWA पर भी लेटेस्ट लोगो।
- **थीम्स व स्कोप्ड एडमिन डिज़ाइन:** प्लेयर ऐप में 11 थीम्स (3 लाइट `sunlit-gold` डिफ़ॉल्ट सहित + 8 डार्क), 8 हेडिंग + 7 बॉडी फॉन्ट्स, 4 स्केल। एडमिन व सुपरएडमिन पैनल (`.pm-admin-shell`) का क्लीन Indigo/Purple लाइट प्रोफेशनल एडमिन डिज़ाइन व फॉन्ट केवल एडमिन पैनल तक स्कोप्ड हो ताकि प्लेयर/लॉगिन UI प्रभावित न हो।
- **नोटिफिकेशन व ऑडिट:** `dedupe_key` के साथ इन-ऐप इनबॉक्स + ऑप्शनल VAPID Web Push, सभी 19 रोल-गेटेड एडमिन टैब्स, ऑडिट लॉग्स और CSV फॉर्मूला-एस्केप्ड एक्सपोर्ट।

## 6. वेरिफिकेशन व डिलीवरी आवश्यकताएँ

कोड लिखने के बाद `npm run lint` (`tsc --noEmit`), `npm run build` (`vite build`), और आइसोलेटेड टेम्प SQLite डेटाबेस पर एंड-टू-एंड ऑटोमेटेड टेस्ट्स (auth, RBAC + SUPPORT ceiling + tenant isolation, timing/lockout, GL-DS minimums, bet & point-credit idempotency, manual UPI duplicate UTR, result settlement, logo upload validation, notification dedupe) चलाकर सभी को `PASS` सत्यापित करो।

--- PROMPT END ---
