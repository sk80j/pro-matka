# PRO MATKA — स्टेप-बाय-स्टेप रीबिल्ड एवं लॉन्च चेकलिस्ट (`REBUILD_CHECKLIST_HI.md`)

> **उद्देश्य:** खाली रिपॉज़िटरी से लेकर पूरी तरह सत्यापित लाइव प्रोडक्शन डिप्लॉयमेंट तक PRO MATKA को दोबारा बनाने के लिए क्रमबद्ध चेकलिस्ट।

---

## चरण 1: प्री-फ़्लाइट व सुरक्षा तैयारी

- [ ] Node.js `v22+` और npm `v10+` इंस्टॉल व सत्यापित करें (`node -v`, `npm -v`)।
- [ ] Git रिपॉज़िटरी व ब्रांच प्रोटेक्शन सेट करें (*verify karna baaki* — आधिकारिक रिमोर्ट तय करें)।
- [ ] `.env.example` से `.env` (लोकल) या होस्टिंग Secret Manager कॉन्फ़िगर करें — कोई सीक्रेट Git में कमिट न करें।
- [ ] Dev, Staging और Production के लिए अलग `DATABASE_PATH` और `UPLOADS_DIR` निर्धारित करें।
- [ ] यदि मौजूदा लाइव ऐप से माइग्रेट कर रहे हैं, तो पहले `./scripts/one-click-build.sh --backup` से हॉट SQLite + uploads बैकअप लेकर इंटीग्रिटी जाँचें।

---

## चरण 2: कोर प्रोजेक्ट व डेटाबेस निर्माण

- [ ] `package.json`, `tsconfig.json`, `vite.config.ts` (`copy-unbundled-src-assets` प्लगइन सहित) और Tailwind CSS v4 सेटअप करें।
- [ ] `server/db.ts` में SQLite WAL मोड (`journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000`) के साथ सभी **23 टेबल्स**, **16 इंडेक्स** (विशेषकर `idx_deposits_unique_active_utr` व `idx_ledger_unique_win_credit`), इडेम्पोटेंट माइग्रेशन और प्रारंभिक `game_rates` / `app_settings` सीड्स लागू करें।
- [ ] `server/security.ts` में `scryptSync` + `timingSafeEqual`, SHA-256 सेशन हैश, `HttpOnly` कुकीज़ (`pm_player_session` 7d, `pm_admin_session` 24h), CSRF जाँच, रेट लिमिटर्स, SSRF गार्ड, 5 रोल्स × 12 परमिशंस और `SUPPORT_FORBIDDEN_PERMISSIONS` सीलिंग लागू करें।
- [ ] `server/uploads.ts` में SQLite `branding_assets` BLOB + डिस्क मिरर व MIME/साइज वैलिडेशन लागू करें।

---

## चरण 3: डोमेन नियम, बैकएंड रूट्स व बैकग्राउंड जॉब्स

- [ ] `src/shared/matkaRules.ts` में 9 मेन गेम्स, 5 स्टारलाइन गेम्स (Open-only), और केवल 3 GL-DS गेम्स (`GALI_LEFT_DIGIT` min ₹50, `GALI_RIGHT_DIGIT` min ₹50, `GALI_JODI` min ₹10) के सख्त नियम लागू करें।
- [ ] `server/settlement.ts` में रिज़ल्ट प्रिव्यू, `confirmed: true` पब्लिश गार्ड, ऑटो बेट सेटलमेंट और डुप्लिकेट पेआउट रोकथाम लागू करें।
- [ ] `server/liveResultEvents.ts` में SSE ब्रॉडकास्ट (`result_update`, `appearance_update`) लागू करें।
- [ ] `server/routes/playerRoutes.ts` में OTP रजिस्ट्रेशन/पासवर्ड रीसेट (`/api/auth/password-reset`), यूनिफाइड रोल-अवेयर लॉगिन, मेन/स्टारलाइन व GL-DS बेट प्लेसमेंट (इडेम्पोटेंसी व बैकएंड टाइमिंग/रिज़ल्ट लॉकआउट सहित), मैनुअल UPI डिपॉज़िट (डुप्लिकेट UTR रिजेक्ट), विड्रॉल होल्ड और नोटिफिकेशन रूट्स लागू करें।
- [ ] `server/routes/adminRoutes.ts` में 19 टैब्स को सपोर्ट करने वाले सभी APIs, टेनेंट आइसोलेशन (`users.admin_id`), आवंटित पॉइंट कोटा, इडेम्पोटेंट Add User Points (`POST /api/admin/users/:id/add-points`), लोगो अपडेट (`GET/PUT /api/admin/logo`), और CSV फॉर्मूला-सेफ एक्सपोर्ट लागू करें।
- [ ] `server/routes/galiDisawarAdminRoutes.ts` में GL-DS गेम CRUD, प्रिव्यू, कन्फर्म पब्लिश और इम्यूटेबल `gali_result_history` ऑडिट ट्रेल लागू करें।
- [ ] `server/routes/superAdminRoutes.ts` में टेनेंट एडमिन मैनेजमेंट, पॉइंट आवंटन, ग्लोबल कॉन्फ़िग, DPBOSS सिंक ट्रिगर और इडेम्पोटेंट मेन मार्केट बल्क इम्पोर्टर (GL-DS बाहर) लागू करें।
- [ ] `server.ts` में Express बूट, SSR थीम/फॉन्ट/आइकन इंजेक्शन (`Cache-Control: no-store`), सर्वर-साइड `/admin` व `/superadmin` रूट गार्ड, `/manifest.webmanifest`, `/sw.js`, और बैकग्राउंड पोलर/शेड्यूलर चालू करें।

---

## चरण 4: फ्रंटएंड UI, थीम्स, सर्च व हैप्टिक फीडबैक

- [ ] `src/shared/appearanceCatalog.ts` व `src/lib/appearance.ts` में सभी 11 थीम्स (`sunlit-gold` डिफ़ॉल्ट), 8 हेडिंग + 7 बॉडी फॉन्ट्स, 4 स्केल व लाइव लोगो अपडेट लागू करें।
- [ ] `AuthScreen.tsx`: Login / Register / Forgot Password (OTP) + `?ref=` — **सुनिश्चित करें कि Login पेज पर Admin Panel बटन न हो।**
- [ ] `PlayerLayout.tsx`: लॉगिन के बाद केवल `admin`/`superadmin` को Admin/SuperAdmin लिंक दिखाएँ; 5-टैब मोबाइल बॉटम नेविगेशन और PWA इंस्टॉल प्रॉम्प्ट जोड़ें।
- [ ] `HomeView.tsx`: केस-इनसेंसिटिव व स्पेस-नॉर्मलाइज़्ड मार्केट सर्च, मैच टेक्स्ट हाइलाइट, “No markets found” + Clear बटन, और 3D चार्ट मोडल लागू करें।
- [ ] `src/lib/blockedFeedback.ts`: बंद/लॉक्ड/बिना-टाइमिंग मार्केट पर टैप करने पर सपोर्टेड मोबाइल पर सिंगल लाइट वाइब्रेशन (`25ms`) + सटीक 2.8s टोस्ट संदेश (`Market Closed`, `Timing Not Set`, `Timing Unavailable`, `Betting Closed`) लागू करें।
- [ ] `GameHubAndPlay.tsx`, `GaliDisawarPlay.tsx`, `PlayerPages.tsx`, `NotificationInboxDrawer.tsx` पूरे करें।
- [ ] `AdminDashboard.tsx`, `AdminLogoSection.tsx`, `AdminAddPointsSection.tsx`, `AdminGaliDisawarSection.tsx`, `SuperAdminSection.tsx` को `.pm-admin-shell` में स्कोप्ड Indigo/Purple एडमिन स्टाइल के साथ लागू करें।

---

## चरण 5: ऑटोमेटेड व मैनुअल QA वेरिफिकेशन

- [ ] `./scripts/one-click-build.sh --verify` चलाएँ और सुनिश्चित करें कि टाइपचेक, प्रोडक्शन बिल्ड, DB इंटीग्रिटी और सभी आइसोलेटेड एंड-टू-एंड टेस्ट्स `PASS` हों।
- [ ] `TEST_PLAN_HI.md` की मैनुअल चेकलिस्ट (मोबाइल लेआउट, फिजिकल मोबाइल वाइब्रेशन, लाइव APITxT SMS, लाइव VAPID Web Push, लाइव DPBOSS सिंक) पूरी करें।
- [ ] सीक्रेट-लीक ऑडिट चलाएँ कि कोई पासवर्ड/कुंजी/व्यक्तिगत नंबर कोड या बिल्ड आउटपुट में न हो।

---

## चरण 6: प्रोडक्शन डिप्लॉय व पोस्ट-लॉन्च मॉनिटरिंग

- [ ] परसिस्टेंट वॉल्यूम (`./data`) माउंट करें और `NODE_ENV=production` के साथ डिप्लॉय करें।
- [ ] रिवर्स प्रॉक्सी पर HTTPS, `X-Forwarded-Proto`, और `/api/results/stream` के लिए `proxy_buffering off` सत्यापित करें।
- [ ] `GET /api/health` -> `200 OK` जाँचें।
- [ ] फर्स्ट-रन Owner लॉगिन करें, ग्लोबल सेटिंग्स, UPI QR, ऐप लोगो, GL-DS टाइमिंग और DPBOSS सिंक सत्यापित करें।
- [ ] दैनिक ऑटोमेटेड SQLite हॉट बैकअप + uploads बैकअप क्रॉन जॉब सेट करें और एक बार अलग टेस्ट डायरेक्टरी में रीस्टोर ड्रिल करें।
