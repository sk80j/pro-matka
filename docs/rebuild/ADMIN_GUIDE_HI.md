# PRO MATKA — एडमिन एवं सुपरएडमिन संचालन गाइड (`ADMIN_GUIDE_HI.md`)

> **उद्देश्य:** यह गाइड PRO MATKA के सभी 5 एडमिन रोल्स, 12 परमिशंस, टेनेंट आइसोलेशन नियम, सभी 19 एडमिन/सुपरएडमिन टैब्स और प्रत्येक संवेदनशील ऑपरेशन के एंड-टू-एंड वर्कफ़्लो का सत्यापित दस्तावेज़ है।

---

## 1. रोल एवं परमिशन मैट्रिक्स (Verified RBAC)

### 1.1 सभी 5 रोल्स

| रोल | `isSuperAdmin` | डेटा स्कोप | डिफ़ॉल्ट परमिशंस | विशेष सुरक्षा सीमाएँ |
|---|---|---|---|---|
| `SUPERADMIN` | हाँ | ग्लोबल (सभी एडमिन्स, सभी यूज़र्स, सभी सेटिंग्स) | सभी 12 परमिशंस | ग्लोबल कॉन्फ़िग, UPI QR एडिट, स्टाफ मैनेजमेंट, एडमिन बनाना व पॉइंट्स आवंटित करना, DPBOSS बल्क इम्पोर्ट |
| `OWNER` | हाँ | ग्लोबल (`SUPERADMIN` समतुल्य) | सभी 12 परमिशंस | फर्स्ट-रन बूटस्ट्रैप से निर्मित प्राथमिक ओनर रोल |
| `ADMIN` | नहीं | **टेनेंट-आइसोलेटेड:** केवल वे यूज़र्स जिनका `users.admin_id = admin.id` है | 7 परमिशंस: `view_dashboard`, `view_users`, `manage_users`, `adjust_balances`, `manage_bets`, `manage_payments`, `view_audit_logs` + `APP_LOGO` व `GALI_DISAWAR` एक्सेस | केवल अपने आवंटित पॉइंट कोटा (`allocated_points - used_points`) के भीतर ही यूज़र्स को पॉइंट्स क्रेडिट या डिपॉज़िट अप्रूव कर सकता है; दूसरे एडमिन के यूज़र्स नहीं देख सकता |
| `FINANCE` | नहीं | ग्लोबल फाइनेंस स्कोप (डिफ़ॉल्ट) | 5 परमिशंस (`view_dashboard`, `view_users`, `manage_payments`, `adjust_balances`, `view_audit_logs` — `db.ts` अनुसार) | स्टाफ/ग्लोबल सिस्टम कॉन्फ़िग/रिज़ल्ट पब्लिशिंग नहीं |
| `SUPPORT` | नहीं | सीमित सपोर्ट स्कोप | 3 परमिशंस (`view_dashboard`, `view_users`, `view_audit_logs` — `db.ts` अनुसार) | **हार्डकोडेड सीलिंग (`SUPPORT_FORBIDDEN_PERMISSIONS`):** `adjust_balances`, `manage_rates`, `manage_results`, `manage_payments`, `manage_settings`, `manage_staff` व यूज़र पासवर्ड रीसेट बैकएंड पर सख्ती से ब्लॉक हैं (भले ही DB में परमिशन जोड़ दी जाए) |

### 1.2 सभी 12 परमिशंस

1. `view_dashboard`
2. `view_users`
3. `manage_users`
4. `adjust_balances`
5. `manage_markets`
6. `manage_rates`
7. `manage_bets`
8. `manage_results`
9. `manage_payments`
10. `manage_settings`
11. `manage_staff`
12. `view_audit_logs`

---

## 2. फर्स्ट-रन ओनर बूटस्ट्रैप व लॉगिन सुरक्षा

- **नए खाली डेटाबेस पर पहला सेटअप:**
  - यदि `ADMIN_OWNER_PASSCODE` एनवायरनमेंट में सेट नहीं है, तो `GET /api/admin/status` बूटस्ट्रैप मोड दिखाता है और पहला ऑपरेटर `POST /api/admin/bootstrap` से एटॉमिक तरीके से `OWNER` अकाउंट बना सकता है।
  - यदि `ADMIN_OWNER_MOBILE` और `ADMIN_OWNER_PASSCODE` सेट हैं, तो `POST /api/admin/bootstrap` बंद रहता है और सर्वर स्टार्टअप पर सुरक्षित रूप से प्रारंभिक ओनर सीड होता है।
- **लॉगिन पेज सुरक्षा:** पब्लिक लॉगिन स्क्रीन पर कोई "Admin Panel" बटन नहीं है।
- **एडमिन पैनल एंट्री:** लॉगिन के बाद केवल `admin` या `superadmin` भूमिका वाले यूज़र को ऐप के टॉप बार में **Admin / SuperAdmin Panel** बटन दिखता है। सामान्य यूज़र द्वारा सीधे `/admin` या `/superadmin` खोलने पर सर्वर `302 /` पर रीडायरेक्ट करता है और सभी `/api/admin/*` व `/api/superadmin/*` APIs `401/403` लौटाती हैं।

---

## 3. सभी 19 एडमिन / सुपरएडमिन नेविगेशन टैब्स (`AdminDashboard.tsx`)

| # | टैब ID | एक्सेस स्तर | मुख्य कार्य |
|---|---|---|---|
| 1 | `SUPER_OVERVIEW` | केवल SuperAdmin | ग्लोबल कुल यूज़र्स, एडमिन्स, वॉल्यूम, डिपॉज़िट/विड्रॉल व आवंटन सारांश |
| 2 | `SUPER_ADMINS` | केवल SuperAdmin | टेनेंट एडमिन बनाना, रेफरल कोड सेट करना, सक्रिय/निष्क्रिय करना, पॉइंट्स आवंटित करना, एडमिन पासवर्ड रीसेट |
| 3 | `SUPER_CONFIG` | केवल SuperAdmin | ग्लोबल min/max बेट, लॉक मिनट्स, डिपॉज़िट/विड्रॉल फीचर फ्लैग्स, DPBOSS सिंक URL/इंटरवल, लाइव सिंक ट्रिगर, DPBOSS मेन मार्केट्स बल्क इम्पोर्ट |
| 4 | `ADMIN_WORKSPACE` | Tenant Admin | स्वयं का रेफरल लिंक/कोड, आवंटित बनाम प्रयुक्त पॉइंट कोटा, अपने यूज़र्स की min/max बेट सेटिंग (`GET/PUT /api/admin/my-settings`) |
| 5 | `DASHBOARD` | `view_dashboard` | दैनिक बेट्स, स्टेक, पेआउट, पेंडिंग डिपॉज़िट/विड्रॉल, बेट समरी (`GET /api/admin/bet-summary`) |
| 6 | `USERS` | `view_users` / `manage_users` | यूज़र सर्च, प्रोफ़ाइल, ब्लॉक/अनब्लॉक, पासवर्ड रीसेट (SUPPORT ब्लॉक), मैनुअल बैलेंस एडजस्टमेंट |
| 7 | `ADD_POINTS` | `adjust_balances` | समर्पित यूज़र सर्च + पॉइंट्स क्रेडिट + कन्फर्मेशन मोडल + इडेम्पोटेंसी + क्रेडिट हिस्ट्री (`AdminAddPointsSection.tsx`) |
| 8 | `MARKETS` | `manage_markets` | मेन व स्टारलाइन मार्केट्स जोड़ना, एडिट करना, टाइमिंग/लॉक मिनट्स/सक्रियता प्रबंधित करना |
| 9 | `GALI_DISAWAR` | SuperAdmin / Admin / `manage_markets` / `manage_results` | समर्पित GL-DS गेम व रिज़ल्ट मैनेजमेंट, कन्फर्मेशन, करेक्शन ऑडिट ट्रेल (`AdminGaliDisawarSection.tsx`) |
| 10 | `RATES` | `manage_rates` | सभी गेम प्रकारों के `base_points` और `payout_points` एडिट करना |
| 11 | `BETS` | `manage_bets` | सभी बेट्स देखना, फ़िल्टर करना, CSV एक्सपोर्ट और इम्यूटेबल बेट करेक्शन (`POST /api/admin/bets/:id/correct`) |
| 12 | `RESULTS` | `manage_results` | मेन/स्टारलाइन रिज़ल्ट ड्राफ्ट/शेड्यूल करना, सेटलमेंट प्रिव्यू देखना और कन्फर्म कर पब्लिश करना |
| 13 | `PAYMENTS` | `manage_payments` | मैनुअल UPI डिपॉज़िट (UTR + स्क्रीनशॉट व्यू) अप्रूव/डिक्लाइन, विड्रॉल अप्रूव/डिक्लाइन + पेआउट रेफरेंस, UPI QR कॉन्फ़िग (केवल SuperAdmin एडिट) |
| 14 | `APP_LOGO` | SuperAdmin / Admin / `manage_settings` | ऐप लोगो अपलोड, लाइव प्रिव्यू, सभी आइकन सिंक (`syncAllIcons`), डिफ़ॉल्ट पर रीसेट (`revertToDefault`) (`AdminLogoSection.tsx`) |
| 15 | `BRANDING` | `manage_settings` | 11 थीम्स, 8 हेडिंग + 7 बॉडी फॉन्ट्स, 4 फॉन्ट स्केल, 4 इमेज स्लॉट्स, `restorePreviousTheme`, `resetToDefaults` |
| 16 | `NOTIFICATIONS` | `manage_settings` | मार्केट ओपन व रिज़ल्ट नोटिफिकेशन सेटिंग्स, डिलीवरी लॉग और VAPID स्टेटस |
| 17 | `SETTINGS` | `manage_settings` | नोटिस बैनर, WhatsApp/Telegram सपोर्ट लिंक, सामान्य ऐप सेटिंग्स |
| 18 | `STAFF` | केवल SuperAdmin (`manage_staff`) | `FINANCE` / `SUPPORT` / स्टाफ अकाउंट्स बनाना, परमिशन अपडेट व डीएक्टिवेट करना |
| 19 | `AUDIT` | `view_audit_logs` | सभी एडमिन/सिस्टम क्रियाओं का सर्च करने योग्य ऑडिट लॉग + CSV एक्सपोर्ट |

---

## 4. प्रमुख एंड-टू-एंड ऑपरेटिंग वर्कफ़्लोज़

### 4.1 यूज़र के लिए पॉइंट्स जोड़ना (`ADD_POINTS`)

1. **अभिनेता व परमिशन:** `SUPERADMIN` / `OWNER` / `ADMIN` (`adjust_balances`)।
2. **फ्लो:** यूज़र नाम/मोबाइल से सर्च करें -> यूज़र चुनें -> पॉइंट्स (अधिकतम 10,000,000) व ऑप्शनल नोट (≤200 अक्षर) भरें -> कन्फर्मेशन मोडल में विवरण जाँचकर कन्फर्म करें।
3. **बैकएंड सुरक्षा:**
   - हर सबमिशन पर यूनिक `idempotencyKey` (`admin_user_point_credits.idempotency_key UNIQUE`) — डबल-क्लिक या रिट्राई से दो बार क्रेडिट नहीं होता।
   - `ADMIN` के लिए टेनेंट ओनरशिप (`user.admin_id === admin.id`) व पर्याप्त आवंटित पॉइंट कोटा (`allocated_points - used_points >= points`) की जाँच होती है।
4. **DB व यूज़र प्रभाव:** एटॉमिक ट्रांज़ैक्शन में `users.balance_points` बढ़ता है, `admin_users.used_points` अपडेट होता है (यदि टेनेंट एडमिन), `ledger_entries` में `ADMIN_CREDIT` और `admin_user_point_credits` + `audit_logs` में रिकॉर्ड बनता है। यूज़र को तुरंत नया बैलेंस और Wallet -> History में क्रेडिट रिकॉर्ड दिखता है।

### 4.2 मैनुअल UPI डिपॉज़िट अप्रूवल (`PAYMENTS`)

1. **अभिनेता:** `manage_payments` वाला एडमिन/सुपरएडमिन।
2. **फ्लो:** `PENDING_REVIEW` डिपॉज़िट चुनें -> UTR नंबर और स्क्रीनशॉट जाँचें -> `APPROVE` या `DECLINE` (नोट सहित) करें।
3. **एटॉमिक सुरक्षा:** `UPDATE deposits SET status = 'COMPLETED' WHERE id = ? AND status = 'PENDING_REVIEW'` कंडीशनल ट्रांज़िशन से रेस कंडीशन में दो बार अप्रूवल असंभव है। अप्रूव होने पर यूज़र का बैलेंस बढ़ता है और `DEPOSIT` लेज़र एंट्री बनती है। डिक्लाइन होने पर वह UTR दोबारा सबमिट किया जा सकता है।

### 4.3 विड्रॉल अप्रूवल / डिक्लाइन (`PAYMENTS`)

1. **अभिनेता:** `manage_payments` वाला एडमिन/सुपरएडमिन।
2. **फ्लो:** `PENDING` विड्रॉल चुनें -> बैंक/UPI विवरण जाँचें -> बाहर पेआउट कर `payoutReference` के साथ `APPROVE` करें, या कारण लिखकर `DECLINE` करें।
3. **DB प्रभाव:**
   - `APPROVE`: `users.held_points` घटता है, `WITHDRAWAL_APPROVED` लेज़र एंट्री बनती है।
   - `DECLINE`: `users.held_points` घटता है और उतनी ही राशि वापस `users.balance_points` में जुड़ती है (`WITHDRAWAL_RELEASE` लेज़र एंट्री)।

### 4.4 गली-दिसावर (GL-DS) गेम व रिज़ल्ट प्रबंधन (`GALI_DISAWAR`)

1. **गेम सेटअप:** नया GL-DS गेम जोड़ें या एडिट करें और `open_time` व `close_time` दोनों सेव करें। दोनों समय सेव होने से पहले मार्केट प्लेयर्स को `Timing not set` दिखाता है और बेटिंग बंद रहती है।
2. **रिज़ल्ट पब्लिश / अपडेट:**
   - स्टेटस `PENDING` (Loading/Pending) या `PUBLISHED` (2-अंकीय फाइनल रिज़ल्ट `00`–`99`) चुनें।
   - पब्लिश से पहले प्रिव्यू (`POST /api/admin/gali-disawar/results/preview`) में प्रभावित बेट्स व पेआउट देखें।
   - कन्फर्मेशन मोडल से सेव करें (`confirmed: true`)।
   - पुराने रिज़ल्ट डिलीट नहीं होते — यदि रिज़ल्ट बदला जाए तो `gali_result_history` में `CORRECTION` ऑडिट (पुराना मान, नया मान, एडमिन, समय, नोट) सेव होता है।
   - पब्लिश होते ही GL-DS बेट्स ऑटो-सेटल होती हैं और SSE से सभी यूज़र्स को लाइव रिज़ल्ट दिखता है।

### 4.5 मेन / स्टारलाइन रिज़ल्ट पब्लिशिंग व DPBOSS सिंक (`RESULTS` / `SUPER_CONFIG`)

1. **मैनुअल पब्लिश:** `RESULTS` टैब में मार्केट व तारीख चुनें -> Open Pana/Digit और/या Close Pana/Digit भरें -> `Preview Settlement` जाँचें -> कन्फर्म कर पब्लिश करें।
2. **ऑटो सिंक:** `SUPER_CONFIG` में DPBOSS सिंक URL, इंटरवल और ऑन/ऑफ टॉगल सेट करें; आवश्यकता पर `Trigger Result Sync` या `Import Main Markets from DPBOSS` चलाएँ (डुप्लिकेट-सुरक्षित; GL-DS को कभी प्रभावित नहीं करता)।

### 4.6 ऐप लोगो बदलना (`APP_LOGO`)

1. **फ्लो:** `APP_LOGO` टैब में PNG/JPEG/WebP/SVG इमेज अपलोड करें (फाइल टाइप व साइज वैलिडेटेड)।
2. **प्रभाव:** नई इमेज SQLite `branding_assets` में `sha256` के साथ सेव होती है, `syncAllIcons` से ऐप आइकन/स्प्लैश अपडेट किया जा सकता है, और `appearance_update` SSE ब्रॉडकास्ट से सभी ऑनलाइन यूज़र्स को तुरंत नया लोगो दिखता है। फेल होने पर पुराना लोगो सुरक्षित रहता है।
3. **रिकवरी:** किसी भी समय `Revert to Default` या `BRANDING` टैब में `Restore Previous Theme` का उपयोग किया जा सकता है।
