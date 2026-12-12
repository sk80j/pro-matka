# PRO MATKA — संपूर्ण हिंदी प्रोडक्ट एवं फीचर स्पेसिफिकेशन (`APP_SPEC_HI.md`)

> **उद्देश्य:** यह दस्तावेज़ लाइव **PRO MATKA** वेब एवं PWA एप्लिकेशन का पूर्ण, सोर्स-कोड-सत्यापित (source-verified) प्रोडक्ट ब्लूप्रिंट है। इसे भविष्य में नए सिरे से ऐप को हूबहू रीबिल्ड करने, फीचर सत्यापन करने और QA के लिए सिंगल सोर्स ऑफ ट्रुथ के रूप में उपयोग किया जा सकता है।
>
> **सुरक्षा व सत्यापन नियम:** इसमें कोई भी पासवर्ड, API key, secret, या व्यक्तिगत मोबाइल नंबर नहीं लिखा गया है। जो बातें केवल कोड/रनटाइम से सत्यापित नहीं हो सकीं या जिनमें बिज़नेस कन्फर्मेशन चाहिए, उन्हें स्पष्ट रूप से **“verify karna baaki”** मार्क किया गया है।

---

## 1. ऐप का संक्षिप्त परिचय व मुख्य आर्किटेक्चर (Product Overview)

- **ब्रांड नाम:** `PRO MATKA` (एडमिन ब्रांडिंग सेटिंग्स से कस्टमाइज़ेबल)।
- **प्रकार:** मोबाइल-फर्स्ट Responsive React SPA + Express + SQLite (WAL मोड) फुल-स्टैक PWA।
- **मुख्य मॉड्यूल:**
  1. **Player App (`/`)**: लॉगिन/रजिस्ट्रेशन/OTP पासवर्ड रीसेट, मेन मार्केट्स, स्टारलाइन मार्केट्स, गली-दिसावर (GL-DS), लाइव मार्केट सर्च, बेटिंग स्लिप, मैनुअल UPI/QR डिपॉज़िट, विड्रॉल, पासबुक/लेज़र, विनिंग हिस्ट्री, नोटिफिकेशन इनबॉक्स + Web Push, भाषा और सपोर्ट।
  2. **Admin Panel (`/admin`)**: रोल-आधारित व टेनेंट-आइसोलेटेड (referral-scoped) एडमिन डैशबोर्ड — यूज़र मैनेजमेंट, पॉइंट्स क्रेडिट, मार्केट्स, GL-DS मैनेजमेंट, रेट्स, बेट्स व करेक्शन, रिज़ल्ट पब्लिशिंग, UPI डिपॉज़िट व विड्रॉल अप्रूवल, ऐप लोगो व ब्रांडिंग, नोटिफिकेशन सेटिंग्स, ऑडिट लॉग्स, CSV एक्सपोर्ट।
  3. **SuperAdmin Panel (`/superadmin`)**: ग्लोबल ओवरव्यू, एडमिन अकाउंट्स बनाना/ब्लॉक करना/पॉइंट्स आवंटित (allocate) करना, ग्लोबल सिस्टम कॉन्फ़िगरेशन, UPI QR कॉन्फ़िगरेशन, DPBOSS रिज़ल्ट सिंक ट्रिगर और DPBOSS मेन मार्केट्स बल्क इम्पोर्ट, स्टाफ मैनेजमेंट।
- **रियल-टाइम सिंक:** Server-Sent Events (`GET /api/results/stream`) से लाइव रिज़ल्ट (`result_update`) तथा लाइव थीम/लोगो अपडेट (`appearance_update`) सभी कनेक्टेड डिवाइसेज़ पर तुरंत रिफ्रेश होते हैं।

---

## 2. पूरी स्क्रीन इन्वेंटरी (Screen-by-Screen Inventory)

### 2.1 ऑथेंटिकेशन व ऑनबोर्डिंग स्क्रीन (`AuthScreen.tsx`)

| फील्ड | विवरण (Source-Verified) |
|---|---|
| **रूट व विज़िबिलिटी** | अनऑथेंटिकेटेड यूज़र्स को `/` पर दिखाई देती है। **लॉगिन पेज पर कोई Admin Panel बटन नहीं है** (लॉक्ड रूल: सामान्य व लॉग्ड-आउट यूज़र्स को एडमिन लिंक नहीं दिखता)। |
| **स्प्लैश / ब्रांडिंग** | कस्टम `splashLogo` या `inAppLogo` (कैश-बस्टेड `?v=<sha256>`), ऑप्शनल `loginBanner`, ब्रांड नाम व टैगलाइन। |
| **टैब्स / मोड्स** | 1) **Login** (मोबाइल + पासवर्ड) · 2) **Register** (नाम, मोबाइल, 6-अंकीय SMS OTP, पासवर्ड, ऑप्शनल रेफरल कोड) · 3) **Forgot Password** (मोबाइल, SMS OTP सत्यापन, नया पासवर्ड)। |
| **रेफरल सपोर्ट** | URL क्वेरी `?ref=<CODE>` से ऑटो-फिल होता है और `GET /api/referral/:code` से वैलिडेट होता है। |
| **वैलिडेशन व स्टेट्स** | 10-अंकीय भारतीय मोबाइल (`6-9` से शुरू), पासवर्ड न्यूनतम लंबाई, OTP 60 सेकंड कूलडाउन, प्रति घंटा अधिकतम 5 OTP, अधिकतम 5 गलत प्रयास; OTP सत्यापन के बाद 10 मिनट वैध सिंगल-यूज़ `verificationToken` मिलता है। |
| **यूनिफाइड रोल-अवेयर लॉगिन** | `POST /api/auth/login` पहले एक्टिव `admin_users` चेक करता है। यदि एडमिन अकाउंट है तो एडमिन सेशन कुकी (`pm_admin_session`) जारी होती है (और यदि जुड़ा यूज़र अकाउंट है तो दोनों कुकी); सामान्य यूज़र लॉगिन पर पुरानी एडमिन कुकी क्लियर होती है। |
| **लीगल मॉडल्स** | ऐप के भीतर Privacy Policy व Terms & Conditions मोडल उपलब्ध हैं। |
| **डेटा सोर्स/सेव** | `POST /api/auth/otp/send`, `POST /api/auth/otp/verify`, `POST /api/auth/register`, `POST /api/auth/password-reset`, `POST /api/auth/login`। |
| **रेस्पॉन्सिव व्यवहार** | मोबाइल पर फुल-स्क्रीन सेंटर्ड कार्ड; डेस्कटॉप पर मैक्स-विड्थ सेंटर्ड लेआउट। |

---

### 2.2 प्लेयर शेल व नेविगेशन (`PlayerLayout.tsx`)

- **विज़िबिलिटी:** केवल लॉग्ड-इन प्लेयर।
- **टॉप बार:** ब्रांड लोगो + नाम, वॉलेट बैलेंस बटन (क्लिक करने पर Wallet खुलता है), 3D नोटिफिकेशन बेल (अनरीड काउंट बैज सहित), **Admin / SuperAdmin पैनल लिंक बटन केवल तब दिखता है जब लॉग्ड-इन यूज़र की भूमिका `admin` या `superadmin` हो**।
- **डेस्कटॉप साइडबार व मोबाइल ड्रॉअर:** Home, Wallet, My Bids, Passbook, Winning History, Game Rates, Starline, Gali Disawar, Profile, Language, Support, PWA Install (यदि इंस्टॉल योग्य हो) + iOS Safari मैनुअल इंस्टॉल गाइड, Logout।
- **मोबाइल बॉटम नेविगेशन (5 टैब्स):** Home, My Bids, Wallet, Passbook, Profile।
- **ब्लॉक्ड-मार्केट फीडबैक ओवरले:** जब यूज़र किसी बंद/लॉक्ड/बिना-टाइमिंग मार्केट पर टैप करता है, तो ऊपरी/मध्य भाग में 2.8 सेकंड का हाइलाइटेड टोस्ट मैसेज और सपोर्टेड मोबाइल पर 1 बार हल्का वाइब्रेशन (`25ms`) ट्रिगर होता है।

---

### 2.3 प्लेयर होम स्क्रीन (`HomeView.tsx`)

| हिस्सा | विवरण (Source-Verified) |
|---|---|
| **डीप-लिंक बैनर** | नोटिफिकेशन से सीधे आने पर संबंधित मार्केट/रिज़ल्ट का हाइलाइट बैनर दिखाता है। |
| **क्विक एक्शन ग्रिड (6 बटन)** | Add Points / Wallet, Withdraw, Starline, Gali Disawar, Game Rates, Support (WhatsApp / Telegram)। |
| **Web Push ऑप्ट-इन स्ट्रिप** | वन-टाइम नोटिफिकेशन अनुमति स्ट्रिप (डिसमिस होने पर `prompt_dismissed_at` सेव होता है)। |
| **नोटिस बैनर** | एडमिन द्वारा सेट किया गया ग्लोबल नोटिस / मार्की टेक्स्ट। |
| **लाइव मार्केट सर्च** | मेन मार्केट लिस्ट के ऊपर क्लीन सर्च बार: केस-इनसेंसिटिव, एक्स्ट्रा स्पेस नॉर्मलाइज़ेशन, टाइप करते ही रीयल-टाइम फ़िल्टर, मैच हुए टेक्स्ट का मार्केट कार्ड में हाइलाइट, कोई मैच न मिलने पर **"No markets found"** + Clear बटन। |
| **मेन मार्केट कार्ड्स** | प्रत्येक कार्ड में मार्केट नाम, ओपन/क्लोज़ टाइमिंग, लाइव रिज़ल्ट फॉर्मेट (`XXX-XX-XXX`), स्टेटस बैज (`Running`, `Closed`, `Timing unavailable`, `Open Closed`, आदि), 3D चार्ट मोडल बटन (ऐतिहासिक रिज़ल्ट), और Play/Closed ऑर्ब बटन। |
| **बंद मार्केट पर टैप** | बंद/लॉक्ड/बिना-टाइमिंग मार्केट पर टैप करने पर प्ले स्क्रीन नहीं खुलती; सटीक संदेश (`Market Closed`, `Timing Unavailable`, `Betting Closed`) + मोबाइल पर हल्का सिंगल वाइब्रेशन चलता है। |
| **डेटा सोर्स** | `GET /api/markets?type=main`, `GET /api/config/public`, SSE `/api/results/stream`। |

---

### 2.4 गेम हब एवं बेट प्ले स्क्रीन — मेन व स्टारलाइन (`GameHubAndPlay.tsx`)

- **प्रवेश:** किसी ओपन मेन मार्केट या स्टारलाइन मार्केट पर टैप करने पर।
- **गेम सिलेक्टर:**
  - **Main Markets (9 गेम प्रकार):**
    1. `SINGLE_DIGIT` (Single Digit — 0–9, Open/Close)
    2. `JODI_DIGIT` (Jodi Digit — 00–99, केवल Open सेशन में)
    3. `SINGLE_PANA` (Single Pana — 120 वैध पाना, Open/Close)
    4. `DOUBLE_PANA` (Double Pana — 90 वैध पाना, Open/Close)
    5. `TRIPLE_PANA` (Triple Pana — 10 वैध पाना, Open/Close)
    6. `HALF_SANGAM` (Half Sangam — Open Pana + Close Digit या Close Pana + Open Digit, केवल Open सेशन में)
    7. `FULL_SANGAM` (Full Sangam — Open Pana + Close Pana, केवल Open सेशन में)
    8. `SP_DP_TP` (SP/DP/TP मोटर/पैटर्न चयन — Open/Close)
    9. `PANNA_FAMILY` (Pana Family / कट पैटर्न चयन — Open/Close)
  - **Starline Markets (5 गेम प्रकार — केवल `OPEN` सेशन):**
    1. `SINGLE_DIGIT`
    2. `SINGLE_PANA`
    3. `DOUBLE_PANA`
    4. `TRIPLE_PANA`
    5. `SP_DP_TP`
- **बेटिंग स्लिप व फ्लो:**
  - सेशन चयन (`OPEN` / `CLOSE` — यदि ओपन रिज़ल्ट आ चुका है तो `OPEN` व Open-only गेम्स लॉक हो जाते हैं)।
  - नंबर इनपुट + पॉइंट्स इनपुट -> पेंडिंग स्लिप में जोड़ना, एडिट या हटाना।
  - कन्फर्मेशन मोडल (कुल पॉइंट्स, मौजूदा बैलेंस, पोस्ट-बेट बैलेंस)।
  - हर सबमिशन पर यूनिक `idempotencyKey` (`POST /api/bets/place`) ताकि डबल-टैप या नेटवर्क रिट्राई से दो बार पैसे न कटें।
  - सफलता पर बेट रसीद (`referenceId`, टाइमस्टैम्प, आइटम ब्रेकअप)।

---

### 2.5 गली-दिसावर (GL-DS) लिस्ट व प्ले स्क्रीन (`PlayerPages.tsx` -> `GaliDisawarView` & `GaliDisawarPlay.tsx`)

- **लिस्ट व्यू (`GaliDisawarView`):** सभी सक्षम GL-DS गेम्स की सूची, एडमिन द्वारा सेट ओपन/क्लोज़ टाइमिंग, आज का रिज़ल्ट (या `Pending/Loading`), और स्टेटस (`Timing not set`, `Open`, `Closed`)।
- **ब्लॉक्ड स्टेट:** यदि एडमिन ने ओपन व क्लोज़ दोनों टाइम सेव नहीं किए हैं तो **“Timing not set”** दिखता है, मार्केट शुरू नहीं होता, और टैप करने पर हल्का वाइब्रेशन + “Timing Not Set” मैसेज दिखता है।
- **अनुमत बेट प्रकार (सख्त नियम — केवल 3):**
  1. `GALI_LEFT_DIGIT` (Left Digit: 0–9, रेट `9x` / कॉन्फ़िगर `GALI_LEFT_DIGIT`, **न्यूनतम ₹50**)
  2. `GALI_RIGHT_DIGIT` (Right Digit: 0–9, रेट `9x` / कॉन्फ़िगर `GALI_RIGHT_DIGIT`, **न्यूनतम ₹50**)
  3. `GALI_JODI` (Jodi: 00–99, रेट `JODI_DIGIT` से लिंक, **न्यूनतम ₹10**)
- **सबमिशन:** समर्पित एंडपॉइंट `POST /api/gali-disawar/bets/place` पर यूनिक `idempotencyKey` (`gd-...`) के साथ। GL-DS बेट्स को मेन `/api/bets/place` पर अस्वीकार किया जाता है।

---

### 2.6 अन्य प्लेयर स्क्रीन्स (`PlayerPages.tsx` व `NotificationInboxDrawer.tsx`)

1. **Starline View (`StarlineView`):** सभी स्टारलाइन टाइम स्लॉट्स की सूची, लाइव रिज़ल्ट, और 5-गेम हब में प्रवेश।
2. **Wallet View (`WalletView` — 4 टैब्स):**
   - **Add Funds:** एडमिन का सक्रिय UPI ID, UPI QR इमेज (`/api/payment/qr-image`), पेमेंट निर्देश, अमाउंट इनपुट, 12-अंकीय/वैध UTR नंबर और पेमेंट स्क्रीनशॉट अपलोड (`POST /api/wallet/deposit/initiate`)। स्टेटस `PENDING_REVIEW` रहता है; डुप्लिकेट UTR ब्लॉक होता है।
   - **Withdraw:** उपलब्ध बैलेंस बनाम `held_points`, न्यूनतम/अधिकतम सीमा, सेव्ड बैंक/UPI पर विड्रॉल रिक्वेस्ट (`POST /api/wallet/withdraw`) — अमाउंट तुरंत `held_points` में लॉक होता है।
   - **Bank Details:** अकाउंट होल्डर नाम, बैंक नाम, अकाउंट नंबर, IFSC, UPI ID (`PUT /api/wallet/bank`)।
   - **History:** डिपॉज़िट हिस्ट्री (ऑथेंटिकेटेड स्क्रीनशॉट लाइटबॉक्स सहित), विड्रॉल हिस्ट्री, और **Admin Point Credit History** (किस एडमिन ने कब कितने पॉइंट्स व नोट के साथ जोड़े)।
3. **My Bids (`MyBidsView`):** मार्केट टाइप/तारीख/स्टेटस फ़िल्टर के साथ सभी पेंडिंग, जीती, हारी और करेक्टेड बेट्स।
4. **Passbook (`PassbookView`):** पूरा क्रेडिट/डेबिट लेज़र (`GET /api/wallet/passbook`) जिसमें पहले और बाद का बैलेंस दिखता है।
5. **Winning History (`WinningHistoryView`):** केवल जीती हुई बेट्स और कुल जीता हुआ पेआउट (`GET /api/bets/winnings`)।
6. **Game Rates (`GameRateView`):** सभी सक्रिय गेम रेट्स (`base_points -> payout_points`, हिंदी व अंग्रेज़ी लेबल सहित)।
7. **Profile (`ProfileView`):** नाम, मोबाइल (रीड-ओनली), रेफरल जानकारी, पासवर्ड/अकाउंट स्टेटस। *नोट: यूज़र अपनी प्रोफ़ाइल से ग्लोबल थीम ओवरराइड नहीं कर सकता (`PATCH /api/auth/profile` थीम फ़ील्ड्स पर `403` देता है)।*
8. **Language (`LanguageView`):** अंग्रेज़ी (`en`) / हिंदी (`hi`) UI भाषा स्विच (लोकल प्रेफरेंस)।
9. **Support (`SupportView`):** एडमिन सेटिंग्स से आने वाले WhatsApp, Telegram और कॉल/सपोर्ट विवरण।
10. **Notification Inbox Drawer (`NotificationInboxDrawer.tsx`):** स्लाइड-ओवर इनबॉक्स, Device Push ऑन/ऑफ टॉगल, `Market Open Alerts` व `Result Alerts` प्रेफरेंस टॉगल, `Mark all read`, और किसी नोटिफिकेशन पर टैप करने से संबंधित मार्केट पर डीप-लिंक नेविगेशन।

---

### 2.7 एडमिन व सुपरएडमिन स्क्रीन्स (`AdminDashboard.tsx` व सब-कंपोनेंट्स)

- **रूट प्रोटेक्शन:** `GET /admin` और `GET /superadmin` पर सर्वर-साइड सेशन व रोल जाँच होती है। अनऑथेंटिकेटेड यूज़र को `/` पर रीडायरेक्ट किया जाता है; सामान्य एडमिन को `/superadmin` से `/admin` पर रीडायरेक्ट किया जाता है।
- **स्कोप्ड विज़ुअल डिज़ाइन:** एडमिन/सुपरएडमिन पैनल `.pm-admin-shell` के भीतर स्कोप्ड Indigo/Purple लाइट प्रोफेशनल एडमिन थीम व रिपॉज़िटरी के निर्धारित फॉन्ट्स का उपयोग करता है, जिससे प्लेयर ऐप की थीम/फॉन्ट प्रभावित नहीं होते।
- **कुल 19 रोल-गेटेड नेविगेशन टैब्स:** `SUPER_OVERVIEW`, `SUPER_ADMINS`, `SUPER_CONFIG`, `ADMIN_WORKSPACE`, `DASHBOARD`, `USERS`, `ADD_POINTS`, `MARKETS`, `GALI_DISAWAR`, `RATES`, `BETS`, `RESULTS`, `PAYMENTS`, `APP_LOGO`, `BRANDING`, `NOTIFICATIONS`, `SETTINGS`, `STAFF`, `AUDIT`।
- इन सभी टैब्स का विस्तृत ऑपरेटिंग मैनुअल `ADMIN_GUIDE_HI.md` में है।

---

## 3. बिजनेस नियम, गेम लॉजिक व टाइमिंग मैट्रिक्स

### 3.1 गेम टाइप और वैलिडेशन नियम (`src/shared/matkaRules.ts`)

| सेगमेंट | गेम कुंजी (`game_type`) | इनपुट फॉर्मेट | सेशन | न्यूनतम बेट | पेआउट रेट स्रोत |
|---|---|---|---|---|---|
| Main / Starline | `SINGLE_DIGIT` | 1 अंक (`0`–`9`) | Main: Open/Close; Starline: Open | ग्लोबल/एडमिन minBet | `game_rates.SINGLE_DIGIT` |
| Main | `JODI_DIGIT` | 2 अंक (`00`–`99`) | केवल `OPEN` | ग्लोबल/एडमिन minBet | `game_rates.JODI_DIGIT` |
| Main / Starline | `SINGLE_PANA` | 3 अलग अंक, आरोही क्रम (`0` सबसे बड़ा मानकर `120` वैध पाना) | Open/Close (Starline: Open) | ग्लोबल/एडमिन minBet | `game_rates.SINGLE_PANA` |
| Main / Starline | `DOUBLE_PANA` | 2 समान + 1 अलग अंक (`90` वैध पाना) | Open/Close (Starline: Open) | ग्लोबल/एडमिन minBet | `game_rates.DOUBLE_PANA` |
| Main / Starline | `TRIPLE_PANA` | तीनों समान अंक (`000`–`999`, `10` वैध पाना) | Open/Close (Starline: Open) | ग्लोबल/एडमिन minBet | `game_rates.TRIPLE_PANA` |
| Main | `HALF_SANGAM` | `PANA-DIGIT` या `DIGIT-PANA` | केवल `OPEN` | ग्लोबल/एडमिन minBet | `game_rates.HALF_SANGAM` |
| Main | `FULL_SANGAM` | `OPEN_PANA-CLOSE_PANA` | केवल `OPEN` | ग्लोबल/एडमिन minBet | `game_rates.FULL_SANGAM` |
| Main / Starline | `SP_DP_TP` | वैध SP/DP/TP चयन से उत्पन्न पाना सूची | Open/Close (Starline: Open) | ग्लोबल/एडमिन minBet | संबंधित पाना रेट |
| Main | `PANNA_FAMILY` | पाना फैमिली से उत्पन्न पाना सूची | Open/Close | ग्लोबल/एडमिन minBet | संबंधित पाना रेट |
| **GL-DS Only** | `GALI_LEFT_DIGIT` | 1 अंक (`0`–`9`), 2-अंकीय रिज़ल्ट का बायाँ अंक | `OPEN` | **₹50 (सख्त)** | `game_rates.GALI_LEFT_DIGIT` (डिफ़ॉल्ट `10 -> 90`, 9x) |
| **GL-DS Only** | `GALI_RIGHT_DIGIT` | 1 अंक (`0`–`9`), 2-अंकीय रिज़ल्ट का दायाँ अंक | `OPEN` | **₹50 (सख्त)** | `game_rates.GALI_RIGHT_DIGIT` (डिफ़ॉल्ट `10 -> 90`, 9x) |
| **GL-DS Only** | `GALI_JODI` | 2 अंक (`00`–`99`), पूरा 2-अंकीय रिज़ल्ट | `OPEN` | **₹10 (सख्त)** | `game_rates.JODI_DIGIT` |

### 3.2 मार्केट टाइमिंग, लॉकआउट और बैकएंड रिजेक्शन नियम

1. **गली-दिसावर (`is_gali_disawar = 1`):**
   - `timing_source = 'ADMIN_GLDS'`।
   - जब तक एडमिन `open_time` और `close_time` दोनों सेव न करे, मार्केट स्टेट **`TIMING_NOT_SET`** (`“Timing not set”`) रहता है। मार्केट शुरू नहीं होता और बैकएंड सभी बेट्स रिजेक्ट करता है।
   - ओवरनाइट शेड्यूल (जैसे रात 10:00 से सुबह 04:00) सपोर्टेड है।
   - `close_time` बीत जाने या 2-अंकीय फाइनल रिज़ल्ट पब्लिश (`RESULT_PUBLISHED`) होने पर बैकएंड बेट्स रिजेक्ट करता है।
2. **DPBOSS-कनेक्टेड मार्केट्स (Main व Starline):**
   - इन मार्केट्स की टाइमिंग DPBOSS कनेक्शन (`timing_source = 'DPBOSS'`) से संचालित होती है।
   - यदि DPBOSS सिंक फेल हो या टाइमिंग उपलब्ध न हो, तो ऐप मार्केट को ओपन नहीं मानता — **`TIMING_UNAVAILABLE`** (`“Timing unavailable.”`) दिखाता है और बैकएंड बेट्स रिजेक्ट करता है।
   - `lock_minutes_before` (डिफ़ॉल्ट 20 मिनट) पहले बेटिंग लॉक होती है।
   - **Open Result आते ही:** उस मार्केट के `OPEN` सेशन (तथा `JODI_DIGIT`, `HALF_SANGAM`, `FULL_SANGAM`) की बेटिंग तुरंत बंद (`OPEN_RESULT_PUBLISHED`) हो जाती है; केवल `CLOSE` सेशन की अनुमत बेट्स क्लोज़ लॉक टाइम तक स्वीकार होती हैं।
   - **Close / Final Result आते ही:** मार्केट के सभी सेशंस बंद (`RESULT_PUBLISHED`) हो जाते हैं।
   - **बैकएंड एनफोर्समेंट:** केवल UI बटन डिसेबल करना काफी नहीं है; `POST /api/bets/place` और `POST /api/gali-disawar/bets/place` सर्वर-साइड पर हर बेट के लिए मार्केट स्टेट, समय और रिज़ल्ट लॉक सत्यापित करते हैं।

### 3.3 बंद मार्केट पर हैप्टिक व विज़ुअल फीडबैक (`src/lib/blockedFeedback.ts`)

- जब यूज़र बंद, लॉक्ड, या बिना टाइमिंग वाले मार्केट पर टैप करता है:
  - सपोर्टेड मोबाइल टच ब्राउज़र पर `navigator.vibrate(25)` **केवल एक बार हल्का** चलता है (120ms डीबाउंस के साथ)।
  - डेस्कटॉप ब्राउज़र पर बिना किसी एरर के शांत नो-ऑप रहता है।
  - स्क्रीन पर 2.8 सेकंड का हाइलाइटेड संदेश कारण के अनुसार दिखता है: **“Market Closed”**, **“Timing Not Set”**, **“Timing Unavailable”**, या **“Betting Closed”**।

### 3.4 रिज़ल्ट व सेटलमेंट नियम (`server/settlement.ts`)

- **प्रिव्यू पहले:** पब्लिश करने से पहले एडमिन `preview` देख सकता है (कितनी बेट्स प्रभावित होंगी, कुल स्टेक, कुल पेआउट, नेट P&L)।
- **कन्फर्मेशन अनिवार्य:** पब्लिश API में `confirmed: true` अनिवार्य है।
- **अंक गणित:**
  - पाना से सिंगल डिजिट: `(d1 + d2 + d3) % 10`।
  - जोड़ी: `${openDigit}${closeDigit}`।
  - जीत की राशि: `Math.floor((bet.points * bet.rate_payout_snapshot) / bet.rate_base_snapshot)`।
- **डुप्लिकेट पेआउट सुरक्षा:** `ledger_entries` पर यूनिक पार्शियल इंडेक्स `idx_ledger_unique_win_credit` (`(reference_id, entry_type) WHERE entry_type = 'BET_WIN_CREDIT'`) एक ही बेट पर दो बार जीत क्रेडिट होने से रोकता है।
- **इम्यूटेबल ऑडिट:** पुराने बेट या GL-DS रिज़ल्ट रिकॉर्ड डिलीट नहीं किए जाते; करेक्शन होने पर `bet_corrections` या `gali_result_history` में पूरा ऑडिट रिकॉर्ड (पुराना मान, नया मान, एडमिन ID, कारण, समय) सुरक्षित रहता है।

### 3.5 वॉलेट व लेज़र इवेंट्स (`ledger_entries.entry_type`)

- `DEPOSIT` — मैनुअल UPI डिपॉज़िट अप्रूव होने पर क्रेडिट।
- `WITHDRAWAL_HOLD` — विड्रॉल रिक्वेस्ट पर `balance_points` से कटकर `held_points` में लॉक।
- `WITHDRAWAL_APPROVED` — एडमिन द्वारा विड्रॉल पेआउट कन्फर्म होने पर `held_points` क्लियर।
- `WITHDRAWAL_RELEASE` / `WITHDRAWAL_REFUND` — विड्रॉल डिक्लाइन होने पर `held_points` वापस `balance_points` में क्रेडिट।
- `BET_DEBIT` — बेट प्लेस होने पर कटौती।
- `BET_WIN_CREDIT` — रिज़ल्ट सेटलमेंट पर जीत की राशि क्रेडिट।
- `ADMIN_CREDIT` / `ADMIN_DEBIT` — एडमिन द्वारा मैनुअल पॉइंट्स जोड़ना या एडजस्टमेंट।

---

## 4. डिज़ाइन सिस्टम, थीम्स, फॉन्ट्स, लोगो व PWA

### 4.1 11 ग्लोबल थीम्स (`src/shared/appearanceCatalog.ts`)

- **3 लाइट थीम्स:**
  1. `sunlit-gold` *(डिफ़ॉल्ट)* — वार्म गोल्डन आइवरी
  2. `pearl-ivory` — क्लीन पर्ल लाइट
  3. `modern-champagne` — सॉफ्ट शैंपेन प्रीमियम लाइट
- **8 डार्क थीम्स:**
  4. `obsidian-gold`
  5. `emerald-royale`
  6. `midnight-sapphire`
  7. `royal-burgundy`
  8. `graphite-platinum`
  9. `deep-teal-luxe`
  10. `copper-noir`
  11. `amethyst-velvet`

### 4.2 टाइपोग्राफी व स्केल्स

- **8 हेडिंग फॉन्ट्स** व **7 बॉडी फॉन्ट्स** (Google Fonts के माध्यम से SSR में प्री-इंजेक्टेड) + **4 फॉन्ट स्केल विकल्प**।
- **स्कोपिंग रूल:** एडमिन व सुपरएडमिन पैनल (`.pm-admin-shell`) का इंडिगो/पर्पल डिज़ाइन व फॉन्ट केवल एडमिन एरिया तक सीमित है; प्लेयर थीम बदलने से एडमिन UI नहीं टूटता और एडमिन CSS प्लेयर UI को नहीं बदलती।

### 4.3 परसिस्टेंट लोगो व ब्रांडिंग एसेट्स

- **4 अपलोड स्लॉट्स:** `inAppLogo`, `externalAppIcon`, `splashLogo`, `loginBanner`।
- **स्टोरेज:** SQLite `branding_assets` टेबल में `BLOB` + `sha256` और डिस्क (`./data/uploads`) में मिरर।
- **कैश-बस्टिंग व लाइव अपडेट:** URL `/api/branding/asset/:slot?v=<sha256>` से सर्व होता है; लोगो अपडेट होने पर `appearance_update` SSE इवेंट तुरंत सभी ऑनलाइन यूज़र्स का लोगो रिफ्रेश करता है और नया पेज लोड / PWA मैनिफेस्ट भी अपडेटेड लोगो दिखाता है।
- **वैलिडेशन:** केवल अनुमत इमेज MIME टाइप व अधिकतम फाइल साइज जाँचा जाता है; अमान्य अपलोड पर पुराना लोगो सुरक्षित रहता है।

### 4.4 PWA क्षमता

- डायनामिक `/manifest.webmanifest` (सक्रिय थीम बैकग्राउंड कलर + लेटेस्ट `externalAppIcon?v=<sha256>`)।
- सर्विस वर्कर `/sw.js` (`public/sw.js`): बैकग्राउंड Web Push नोटिफिकेशन डिस्प्ले और क्लिक करने पर क्लाइंट विंडो को `PRO_MATKA_NOTIFICATION_NAVIGATE` संदेश भेजकर सही मार्केट स्क्रीन पर ले जाना।

---

## 5. खुले प्रश्न / “Verify Karna Baaki” सूची (Open Questions for Business Sign-Off)

रीबिल्ड या नए प्रोडक्शन डिप्लॉयमेंट से पहले निम्न बिंदुओं की पुष्टि बिज़नेस/ओनर से करना आवश्यक है:

1. **Git रिपॉज़िटरी व ब्रांचिंग रणनीति — *verify karna baaki*:** वर्तमान लाइव वर्कस्पेस में `.git` डायरेक्टरी नहीं मिली। रीबिल्ड के लिए आधिकारिक Git होस्ट (GitHub/GitLab), `main`/`staging` ब्रांच प्रोटेक्शन और CI/CD पाइपलाइन तय करनी होगी।
2. **प्रोडक्शन होस्टिंग प्रदाता व डोमेन/SSL — *verify karna baaki*:** सर्वर किस क्लाउड/VPS (जैसे Cloud Run, Render, Railway, VPS + Nginx/Caddy) पर होस्ट है और कस्टम डोमेन/TLS टर्मिनेशन कैसे कॉन्फ़िगर है, यह कोड से सत्यापित नहीं है।
3. **DPBOSS लाइव स्क्रैपिंग व मिसिंग टाइमिंग वाले मार्केट्स — *verify karna baaki*:** `https://dpbossss.com/` की HTML संरचना भविष्य में बदल सकती है; जिन मेन मार्केट्स की टाइमिंग सोर्स पेज पर उपलब्ध न हो, उनके लिए एडमिन मैनुअल टाइमिंग पॉलिसी की पुष्टि करनी होगी।
4. **APITxT SMS DLT टेम्पलेट व प्रोडक्शन कोटा — *verify karna baaki*:** लाइव SMS OTP के लिए प्रोडक्शन `APITXT_API_KEY`, DLT-अप्रूव्ड `APITXT_TEMPLATE_ID` और `APITXT_SENDER_ID` की सक्रियता एक्सटर्नल डैशबोर्ड पर वेरिफाई करनी होगी।
5. **Web Push (VAPID) प्रोडक्शन कुंजियाँ — *verify karna baaki*:** प्रोडक्शन में स्थायी `VAPID_PUBLIC_KEY` और `VAPID_PRIVATE_KEY` सेट हैं या नहीं, यह एनवायरनमेंट से वेरिफाई करना होगा (बदलने पर पुराने पुश सब्सक्रिप्शन अमान्य हो जाते हैं)।
6. **लीगल टेक्स्ट व कस्टमर सपोर्ट कॉन्टैक्ट्स — *verify karna baaki*:** Privacy Policy, Terms & Conditions, और आधिकारिक WhatsApp/Telegram सपोर्ट लिंक प्रोडक्शन डिप्लॉय से पहले अपडेट व सत्यापित करने होंगे।
7. **डिपॉज़िट/विड्रॉल SLA व नियामक अनुपालन — *verify karna baaki*:** न्यूनतम/अधिकतम डिपॉज़िट व विड्रॉल सीमा, मैनुअल UPI वेरिफिकेशन समय-सीमा और स्थानीय कानूनी आवश्यकताएँ।
8. **अनुपयोगी पैकेज `@google/genai` — *verify karna baaki*:** यह `package.json` में स्टार्टर टेम्पलेट से मौजूद है, पर ऐप कोड में कहीं उपयोग नहीं होता; नए रीबिल्ड में इसे हटाया जा सकता है।
