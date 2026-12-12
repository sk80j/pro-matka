# PRO MATKA — परीक्षण योजना एवं सत्यापन रिपोर्ट (`TEST_PLAN_HI.md`)

> **उद्देश्य:** यह दस्तावेज़ PRO MATKA के सभी क्रिटिकल सुरक्षा, वित्तीय, गेम-लॉजिक, एडमिन, थीम/लोगो, बैकअप और मोबाइल UX टेस्ट केसेज़ को परिभाषित करता है और इस सत्र में चलाए गए वास्तविक नॉन-डिस्ट्रक्टिव परीक्षणों के सटीक परिणाम दर्ज करता है।

---

## 1. टेस्ट मैट्रिक्स (ऑटोमेटेड + मैनुअल स्वीकृति परीक्षण)

| ID | श्रेणी | सत्यापित किए जाने वाले नियम | माध्यम |
|---|---|---|---|
| **T-01** | **लॉगिन, सेशन रिफ्रेश व रूट गार्ड** | Login पेज पर Admin बटन न दिखे; First-run Owner बूटस्ट्रैप/लॉगिन -> `HttpOnly` कुकी -> `GET /api/admin/me` व `GET /api/auth/me` पर सेशन persist हो; Logout पर सेशन रद्द हो; अनऑथेंटिकेटेड यूज़र को `GET /admin` व `GET /superadmin` पर `302 /` मिले। | Automated (Temp DB) + Manual UI |
| **T-02** | **RBAC, SUPPORT सीलिंग व टेनेंट आइसोलेशन** | सामान्य प्लेयर को `/api/admin/*` व `/api/superadmin/*` पर `401/403` मिले; `SUPPORT` रोल को `adjust_balances`, `manage_payments`, `manage_rates`, `manage_results`, `manage_settings`, `manage_staff` व पासवर्ड रीसेट पर `403` मिले; `ADMIN` रोल को `/api/superadmin/*` पर `403` मिले, केवल अपने रेफरल यूज़र (`admin_id`) ही दिखें और आवंटित पॉइंट कोटा से अधिक क्रेडिट ब्लॉक हो। | Automated (Temp DB) |
| **T-03** | **लोगो व थीम परसिस्टेंस + अपलोड वैलिडेशन** | अमान्य फाइल/डेटा URL (`PUT /api/admin/logo`) `400` से रिजेक्ट हो और पुराना लोगो न मिटे; वैध PNG अपलोड SQLite `branding_assets` में `sha256` सहित सेव हो और `GET /api/branding/asset/inAppLogo` पर `200 image/png` सर्व हो; ऑनलाइन यूज़र को SSE `appearance_update` मिले। | Automated (Temp DB) + Manual Browser |
| **T-04** | **मार्केट एडिटिंग व GL-DS टाइमिंग नियम** | बिना `open_time`/`close_time` वाला GL-DS मार्केट `TIMING_NOT_SET` दिखाए और बेट रिजेक्ट करे; दोनों टाइम सेव करने के बाद ही ओपन हो; GL-DS बेट्स `/api/bets/place` पर अस्वीकार हों और `/api/gali-disawar/bets/place` पर केवल `GALI_LEFT_DIGIT` (min ₹50), `GALI_RIGHT_DIGIT` (min ₹50), `GALI_JODI` (min ₹10) स्वीकार हों; कम स्टेक पर `400` मिले। | Automated (Temp DB) |
| **T-05** | **गेम वैलिडेशन नियम** | अमान्य पाना (जैसे `999` Single Pana में या `120` अक्रमिक अंक), अमान्य जोड़ी (`100`, `7`), अमान्य सिंगल डिजिट (`12`) बैकएंड पर रिजेक्ट हों; वैध चयन स्वीकार हों। | Automated (Temp DB) |
| **T-06** | **DPBOSS टाइमिंग व ओपन/क्लोज़ रिज़ल्ट लॉकआउट** | `timing_source='DPBOSS'` मार्केट जब सिंक अनुपलब्ध हो तो `TIMING_UNAVAILABLE` दिखाए व बेट रिजेक्ट करे; Open रिज़ल्ट पब्लिश होने पर `OPEN` सेशन/Jodi/Sangam बेट्स रिजेक्ट हों (`OPEN_RESULT_PUBLISHED`), जबकि `CLOSE` सेशन क्लोज़ टाइम तक खुले रहें; Final/Close रिज़ल्ट पब्लिश होने पर सभी सेशंस बंद (`RESULT_PUBLISHED`) हों। | Automated (Temp DB) |
| **T-07** | **बैलेंस कंसिस्टेंसी, नेगेटिव प्रोटेक्शन व बेट इडेम्पोटेंसी** | अपर्याप्त बैलेंस पर बेट रिजेक्ट हो (`INSUFFICIENT_BALANCE`); एक ही `idempotencyKey` से दो बार `POST /api/bets/place` या `POST /api/gali-disawar/bets/place` भेजने पर बैलेंस केवल **एक बार** कटे (`duplicatePrevented: true`)। | Automated (Temp DB) |
| **T-08** | **मैनुअल UPI डिपॉज़िट + डुप्लिकेट UTR + एटॉमिक अप्रूवल** | वैध स्क्रीनशॉट + UTR के साथ `POST /api/wallet/deposit/initiate` -> `PENDING_REVIEW`; उसी सक्रिय UTR से दूसरी रिक्वेस्ट `409` से रिजेक्ट हो; एडमिन `COMPLETED` करने पर बैलेंस एक बार बढ़े और दोबारा अप्रूवल `400/409` से ब्लॉक हो। | Automated (Temp DB) |
| **T-09** | **एडमिन Add User Points + इडेम्पोटेंसी + हिस्ट्री** | `POST /api/admin/users/:id/add-points` से यूज़र का बैलेंस बढ़े, `admin_user_point_credits` व `ledger_entries` में रिकॉर्ड बने; उसी `idempotencyKey` से दोबारा कॉल करने पर बैलेंस दूसरी बार न बढ़े; यूज़र को `/api/wallet/summary` व पासबुक में अपडेटेड बैलेंस व क्रेडिट रिकॉर्ड दिखे। | Automated (Temp DB) |
| **T-10** | **रिज़ल्ट पब्लिशिंग, सेटलमेंट व GL-DS ऑडिट ट्रेल** | `confirmed: true` के बिना पब्लिश रिजेक्ट हो; कन्फर्म पब्लिश पर जीतने वाली बेट को सही पेआउट (`WON`) और हारने वाली को `LOST` मार्क मिले; `idx_ledger_unique_win_credit` से दोहरा पेआउट न हो; GL-DS करेक्शन पर पुराना रिकॉर्ड डिलीट न होकर `gali_result_history` में `PUBLISH` व `CORRECTION` दोनों रहें। | Automated (Temp DB) |
| **T-11** | **नोटिफिकेशन डिडुप्लिकेशन** | एक ही `dedupe_key` पर `notification_events` में दूसरी एंट्री न बने और यूज़र को डुप्लिकेट इनबॉक्स नोटिफिकेशन न जाए। | Automated (Temp DB) |
| **T-12** | **SQLite इंटीग्रिटी, टाइपचेक व प्रोडक्शन बिल्ड** | लाइव `./data/app.db` पर रीड-ओनली `PRAGMA integrity_check` = `ok`; `npm run lint` (`tsc --noEmit`) व `npm run build` (`vite build`) बिना एरर पास हों। | Automated |
| **T-13** | **मोबाइल लेआउट, मार्केट सर्च व बंद मार्केट वाइब्रेशन** | मोबाइल व्यूपोर्ट पर 5-टैब बॉटम नेव, केस-इनसेंसिटिव सर्च व टेक्स्ट हाइलाइट, “No markets found” + Clear; बंद मार्केट पर टैप करने पर फिजिकल एंड्रॉयड मोबाइल पर 1 हल्का वाइब्रेशन (`25ms`) + सटीक टोस्ट संदेश, और डेस्कटॉप पर बिना एरर केवल संदेश दिखे। | Manual Device / Browser |

---

## 2. वास्तविक निष्पादित कमांड्स एवं परिणाम (Executed Verification Log)

निम्नलिखित कमांड इस सत्र में **लाइव ऐप या `./data/app.db` में बिना कोई बदलाव किए** चलाए गए:

1. **कमांड:** `chmod +x scripts/one-click-build.sh && ./scripts/one-click-build.sh --verify`
   - **एग्ज़िट कोड:** `0` (सफल)
   - **टूलचेन व एनवायरनमेंट जाँच (`--check-env`):** `PASS` (`Node v22.23.5`, `npm 10.9.9`; शेल में 3/19 env vars सेट — कोई भी मान प्रिंट नहीं किया गया)।
   - **लाइव `./data/app.db` रीड-ओनली इंटीग्रिटी जाँच (`PRAGMA integrity_check`):** **`WARN` (महत्वपूर्ण लाइव फाइंडिंग)** — 23 यूज़र टेबल्स मौजूद हैं, लेकिन मौजूदा लाइव `./data/app.db` में SQLite B-tree पेज विसंगतियाँ (`btreeInitPage() returns error code 11`, `Rowid out of order`, `Page 167–173: never used`) मिलीं। सुरक्षा नियम के तहत लाइव DB को बिल्कुल छुआ नहीं गया है; ओनर को सुरक्षित ऑफलाइन कॉपी पर `.recover` बैकअप-ड्रिल की सलाह दी गई है।
   - **TypeScript स्टैटिक टाइपचेक (`npm run lint` / `tsc --noEmit`):** **`PASS`** (0 एरर)।
   - **प्रोडक्शन फ्रंटएंड बिल्ड (`npm run build` / `vite build`):** **`PASS`** (`dist/index.html` व एसेट्स 1.61s में निर्मित)।
   - **आइसोलेटेड खाली टेम्प-DB बूट चेक:** **`WARN` (महत्वपूर्ण रीबिल्ड बग मिला)** — एकदम नए खाली डेटाबेस पर `server/db.ts:386` में `SqliteError: no such column: timing_synced_at` आता है क्योंकि `UPDATE markets SET timing_source = 'DPBOSS', timing_synced_at = ...` लाइन 397 के `ALTER TABLE markets ADD COLUMN timing_synced_at TEXT` से पहले चलता है। लाइव कोडबेस को बिना छुए, केवल `/tmp/pm_verify_*/test.db` में यह कॉलम जोड़कर आगे के सभी एंड-टू-एंड API परीक्षण चलाए गए।
   - **आइसोलेटेड टेम्प-DB एंड-टू-एंड API व डेटाबेस टेस्ट्स (14/14 `PASS`):**
     - `T-01a` (`PASS`): `GET /api/health` -> `200 OK`।
     - `T-01b` (`PASS`): अनऑथेंटिकेटेड `GET /admin` व `GET /superadmin` -> `302 /`।
     - `T-01c` (`PASS`): फर्स्ट-रन Owner बूटस्ट्रैप (`POST /api/admin/bootstrap`) व सेशन परसिस्टेंस (`GET /api/admin/me`)।
     - `T-02a` (`PASS`): सामान्य प्लेयर `/api/admin/*` व `/api/superadmin/*` से ब्लॉक (`401/403`)।
     - `T-02b` (`PASS`): `SUPPORT` रोल की हार्डकोडेड सीलिंग (पॉइंट्स क्रेडिट व पासवर्ड रीसेट पर `403`)।
     - `T-02c` (`PASS`): टेनेंट `ADMIN` आइसोलेशन, `/superadmin` -> `302 /admin`, अन्य यूज़र पर ब्लॉक और आवंटित पॉइंट कोटा कैप।
     - `T-03` (`PASS`): लोगो अपलोड वैलिडेशन (`text/plain` -> `400`), वैध PNG SQLite `branding_assets` में सेव और `GET /api/branding/asset/inAppLogo` पर `200 image/png` सर्व।
     - `T-09` (`PASS`): SuperAdmin पॉइंट आवंटन + Admin Add User Points इडेम्पोटेंसी (`duplicatePrevented: true`) व प्लेयर `/api/wallet/summary` बैलेंस अपडेट।
     - `T-08` (`PASS`): SuperAdmin UPI कॉन्फ़िग + मैनुअल UPI डिपॉज़िट + डुप्लिकेट UTR रिजेक्शन (`409`) + एटॉमिक एक-बार अप्रूवल।
     - `T-04 & T-07` (`PASS`): GL-DS बिना टाइमिंग `TIMING_NOT_SET` ब्लॉक, मेन `/api/bets/place` पर GL-DS रिजेक्ट, टाइमिंग सेव के बाद Left Digit min ₹50 / Jodi min ₹10 और बेट इडेम्पोटेंसी (`duplicatePrevented: true`)।
     - `T-10` (`PASS`): GL-DS बिना `confirmed: true` के रिजेक्ट, कन्फर्म पब्लिश पर ऑटो सेटलमेंट, पब्लिश के बाद बेट लॉकआउट और `gali_result_history` ऑडिट रिकॉर्ड।
     - `T-05 & T-06` (`PASS`): DPBOSS सिंक अनुपलब्ध होने पर `TIMING_UNAVAILABLE` बैकएंड रिजेक्शन और अमान्य Single Pana (`999`) रिजेक्शन।
     - `T-11` (`PASS`): `notification_events.dedupe_key` यूनिक कंस्ट्रेंट डेटाबेस स्तर पर सत्यापित।
     - `T-01d` (`PASS`): `POST /api/admin/logout` के बाद सेशन रद्द (`401`)।

2. **कमांड:** सीक्रेट-लीक ऑडिट (`grep` ओवर `/docs/rebuild/` व `/scripts/`) — पुष्टि कि किसी भी डॉक्यूमेंट या स्क्रिप्ट में कोई लाइव API कुंजी, पासवर्ड, टोकन या व्यक्तिगत मोबाइल नंबर नहीं है।

---

## 3. वे आइटम्स जिन्हें इस सत्र में लाइव/एक्सटर्नल टेस्ट नहीं किया गया (Honest Untested / Manual Scope)

निम्नलिखित परीक्षण बाहरी प्रोडक्शन सेवाओं या फिजिकल हार्डवेयर पर निर्भर करते हैं, इसलिए इन्हें नए एनवायरनमेंट/डिप्लॉयमेंट के समय मैनुअल सत्यापित करना आवश्यक है:
1. लाइव **APITxT SMS OTP** डिलीवरी (प्रोडक्शन `APITXT_API_KEY` व DLT टेम्पलेट के साथ)।
2. लाइव ब्राउज़र **Web Push Notification** डिलीवरी (प्रोडक्शन `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` व HTTPS डोमेन पर)।
3. लाइव **`https://dpbossss.com/`** नेटवर्क स्क्रैपिंग व शेड्यूल्ड पोलर सिंक (आइसोलेटेड टेस्ट में ऑफलाइन मोड उपयोग किया जाता है)।
4. फिजिकल Android/iOS डिवाइस पर **PWA इंस्टॉल, स्पर्श हैप्टिक वाइब्रेशन (`navigator.vibrate(25)`), और मोबाइल रेस्पॉन्सिव लेआउट**।
5. लाइव **होस्टिंग सर्वर डिप्लॉयमेंट, HTTPS सर्टिफिकेट और रिवर्स प्रॉक्सी SSE बफ़रिंग** जाँच।
