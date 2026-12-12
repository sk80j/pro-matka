# PRO MATKA — बिल्ड, डिप्लॉय, बैकअप एवं ऑपरेशन गाइड (`BUILD_DEPLOY_HI.md`)

> **उद्देश्य:** यह दस्तावेज़ नए एनवायरनमेंट में PRO MATKA को सुरक्षित रूप से सेटअप, बिल्ड, वेरिफाई, डिप्लॉय, बैकअप और रोलबैक करने की पूरी प्रक्रिया बताता है। इसमें किसी भी सीक्रेट या API कुंजी का वास्तविक मान शामिल नहीं है।

---

## 1. सिस्टम आवश्यकताएँ (Prerequisites)

- **Node.js:** `v22.x` या नया (लाइव सत्यापित: `v22.23.5`)
- **npm:** `v10.x` या नया (लाइव सत्यापित: `10.9.9`)
- **OS / बिल्ड टूल्स:** Linux (x64/arm64) जहाँ `better-sqlite3` के प्रीबिल्ट बाइनरी या `python3`/`make`/`g++` उपलब्ध हों।
- **परसिस्टेंट स्टोरेज:** `./data` डायरेक्टरी के लिए परसिस्टेंट डिस्क/वॉल्यूम अनिवार्य है (ताकि डिप्लॉय/रीस्टार्ट पर `app.db` और `uploads/` नष्ट न हों)।

---

## 2. एनवायरनमेंट वेरिएबल्स चेकलिस्ट (केवल नाम — मान कभी कोड/डॉक्स में न लिखें)

कॉन्फ़िगरेशन स्थान: होस्टिंग प्लेटफॉर्म के Secret Manager / Environment Variables या सर्वर पर लोकल `.env` फ़ाइल (`.gitignore` में शामिल)। टेम्पलेट फ़ाइल: `.env.example`।

| वेरिएबल नाम | अनिवार्य? | उपयोग | न होने पर सेफ-मोड व्यवहार |
|---|---|---|---|
| `PORT` | वैकल्पिक | HTTP पोर्ट | डिफ़ॉल्ट `3000` |
| `NODE_ENV` | प्रोडक्शन में अनिवार्य | `development` / `production` | प्रोडक्शन में `production` सेट करें (स्टैटिक `dist/` सर्व होता है, सुरक्षित कुकी फ्लैग्स सक्रिय होते हैं) |
| `APP_URL` | प्रोडक्शन में अनुशंसित | ऐप का पब्लिक बेस URL (`https://...`) | रेफरल लिंक व कैनोनिकल URL हेतु |
| `DATABASE_PATH` | वैकल्पिक | SQLite फ़ाइल पथ | डिफ़ॉल्ट `./data/app.db` |
| `UPLOADS_DIR` | वैकल्पिक | अपलोड्स डायरेक्टरी | डिफ़ॉल्ट `./data/uploads` |
| `ADMIN_OWNER_MOBILE` | वैकल्पिक (प्रोडक्शन अनुशंसित) | प्रारंभिक Owner एडमिन का मोबाइल | न होने पर वन-टाइम `/api/admin/bootstrap` सक्रिय |
| `ADMIN_OWNER_PASSCODE` | वैकल्पिक (प्रोडक्शन अनुशंसित) | प्रारंभिक Owner पासवर्ड | सेट होने पर पब्लिक `/api/admin/bootstrap` डिसेबल हो जाता है |
| `APITXT_API_KEY` | लाइव SMS OTP हेतु अनिवार्य | APITxT SMS गेटवे कुंजी | न होने पर OTP भेजना सुरक्षित एरर देता है (क्रैश नहीं) |
| `APITXT_TEMPLATE_ID` | लाइव SMS OTP हेतु अनिवार्य | DLT अप्रूव्ड टेम्पलेट ID | न होने पर लाइव SMS नहीं जाता |
| `APITXT_SENDER_ID` | लाइव SMS OTP हेतु अनिवार्य | DLT अप्रूव्ड सेंडर ID | न होने पर डिफ़ॉल्ट/एरर |
| `RESULT_SYNC_ENABLED` | वैकल्पिक | DPBOSS ऑटो सिंक (`true`/`false`) | डिफ़ॉल्ट कॉन्फ़िग/ऑफ |
| `RESULT_SYNC_URL` | वैकल्पिक | DPBOSS/रिज़ल्ट सोर्स URL | सुपरएडमिन कॉन्फ़िग से भी सेट हो सकता है |
| `RESULT_SYNC_INTERVAL_SEC` | वैकल्पिक | सिंक अंतराल (सेकंड) | डिफ़ॉल्ट सुरक्षित अंतराल |
| `RESULT_API_KEY` | वैकल्पिक | एक्सटर्नल रिज़ल्ट API कुंजी | न होने पर केवल पब्लिक/मैनुअल मोड |
| `RESULT_API_ENDPOINT` | वैकल्पिक | एक्सटर्नल रिज़ल्ट JSON एंडपॉइंट | न होने पर स्किप |
| `RESULT_POLL_INTERVAL_SEC` | वैकल्पिक | एक्सटर्नल पोलर अंतराल | डिफ़ॉल्ट अंतराल |
| `VAPID_PUBLIC_KEY` | Web Push हेतु अनिवार्य | ब्राउज़र पुश पब्लिक कुंजी | न होने पर पुश ग्रेसफुली डिसेबल, इन-ऐप इनबॉक्स चलता रहता है |
| `VAPID_PRIVATE_KEY` | Web Push हेतु अनिवार्य | ब्राउज़र पुश प्राइवेट कुंजी | न होने पर पुश डिसेबल |
| `VAPID_SUBJECT` | Web Push हेतु अनुशंसित | `mailto:admin@yourdomain.com` | डिफ़ॉल्ट/पुश मेटाडेटा |
| `DISABLE_HMR` | वैकल्पिक | `true` होने पर Vite HMR बंद | प्रोडक्शन में आवश्यक नहीं |

### एनवायरनमेंट सेपरेशन नियम (Dev / Staging / Prod)

- **Dev / Staging / Prod** के लिए अलग `DATABASE_PATH`, अलग `UPLOADS_DIR`, अलग `VAPID_*` कुंजियाँ और अलग `ADMIN_OWNER_PASSCODE` रखें।
- कभी भी Staging टेस्टिंग के लिए प्रोडक्शन `./data/app.db` को सीधे माउंट न करें।

---

## 3. सटीक बिल्ड, स्टार्ट व हेल्थ-चेक कमांड्स

```bash
# 1. डिपेंडेंसी इंस्टॉल (क्लीन रिप्रोड्यूसिबल इंस्टॉल)
npm ci

# 2. TypeScript स्टैटिक टाइप चेक (लिंट)
npm run lint

# 3. फ्रंटएंड प्रोडक्शन बंडल (dist/ + dist/src/assets)
npm run build

# 4. प्रोडक्शन सर्वर स्टार्ट (NODE_ENV=production)
NODE_ENV=production PORT=3000 npm start

# 5. हेल्थ चेक
curl -fsS http://127.0.0.1:3000/api/health
```

- `npm start` internally `tsx server.ts` चलाता है जो `NODE_ENV=production` होने पर `dist/` से फ्रंटएंड सर्व करता है, SSR थीम/फॉन्ट्स इंजेक्ट करता है और सभी `/api/*` रूट्स व शेड्यूलर चालू करता है।

---

## 4. वन-क्लिक सेफ बिल्ड एवं वेरिफिकेशन स्क्रिप्ट (`/scripts/one-click-build.sh`)

इस प्रोजेक्ट में एक इडेम्पोटेंट, नॉन-डिस्ट्रक्टिव स्क्रिप्ट शामिल है जो लाइव डेटाबेस को छुए बिना पूरा प्री-फ़्लाइट, बैकअप, टाइपचेक, बिल्ड और आइसोलेटेड टेम्प-DB टेस्ट चलाती है:

```bash
# डिफ़ॉल्ट: एनवायरनमेंट चेक + रीड-ओनली DB इंटीग्रिटी + टाइपचेक + बिल्ड + आइसोलेटेड टेस्ट्स
./scripts/one-click-build.sh --verify

# केवल एनवायरनमेंट व टूलचेन जाँच (कोई सीक्रेट मान प्रिंट नहीं होता)
./scripts/one-click-build.sh --check-env

# सुरक्षित टाइमस्टैम्प्ड SQLite + uploads बैकअप बनाना (लाइव DB को बदले बिना)
./scripts/one-click-build.sh --backup

# डिपेंडेंसी इंस्टॉल + बिल्ड + टेस्ट्स
./scripts/one-click-build.sh --install --verify

# बिल्ड के बाद प्रोडक्शन स्टार्ट + हेल्थ चेक (केवल नए सर्वर/स्टेजिंग पर चलाएँ, लाइव कंटेनर में नहीं)
./scripts/one-click-build.sh --verify --start --health-check
```

---

## 5. लाइव SQLite व अपलोड्स का सुरक्षित बैकअप और रीस्टोर

### 5.1 हॉट बैकअप (लाइव सर्वर चलते समय भी सुरक्षित)

> `cp data/app.db ...` से WAL ट्रांज़ैक्शन अधूरे कॉपी हो सकते हैं। हमेशा SQLite के Online Backup API का उपयोग करें:

```bash
mkdir -p ./backups
STAMP=$(date -u +"%Y%m%dT%H%M%SZ")

# 1. कंसिस्टेंट SQLite हॉट बैकअप (better-sqlite3 के .backup() से)
node -e '
const Database = require("better-sqlite3");
const db = new Database("./data/app.db", { readonly: true });
db.backup(`./backups/app-${process.env.STAMP}.db`).then(() => {
  db.close();
  console.log("Backup complete");
});
' STAMP="$STAMP"

# 2. uploads डायरेक्टरी का बैकअप
if [ -d "./data/uploads" ]; then
  tar -czf "./backups/uploads-${STAMP}.tar.gz" -C ./data uploads
fi
```

### 5.2 बैकअप इंटीग्रिटी सत्यापन व ऑफलाइन रिकवरी

```bash
node -e '
const Database = require("better-sqlite3");
const db = new Database(process.argv[1], { readonly: true });
console.log("integrity_check:", db.pragma("integrity_check", { simple: true }));
db.close();
' "./backups/app-${STAMP}.db"
```

> **यदि `PRAGMA integrity_check` `ok` के बजाय B-tree/page एरर दिखाए:** कभी भी लाइव `app.db` पर सीधे रिपेयर न चलाएँ। पहले सर्वर को मेंटेनेंस विंडो में रोककर पूरी `data/` डायरेक्टरी की कॉपी बनाएं, फिर कॉपी पर `sqlite3 copy.db ".recover" | sqlite3 recovered.db` चलाकर `PRAGMA integrity_check` = `ok` और सभी महत्वपूर्ण टेबल रो काउंट (`users`, `bets`, `ledger_entries`, `markets`, `branding_assets`) सत्यापित करने के बाद ही रिप्लेस करें।

### 5.3 रीस्टोर व रोलबैक प्रक्रिया

1. **ट्रैफ़िक रोकें / सर्वर स्टॉप करें** ताकि कोई सक्रिय राइट न हो।
2. **वर्तमान फ़ाइलों को सेफ्टी फ़ोल्डर में मूव करें** (डिलीट न करें): `mv ./data/app.db* ./backups/pre-restore-${STAMP}/`।
3. **वेरिफाइड बैकअप कॉपी करें:** `cp ./backups/app-<STAMP>.db ./data/app.db` और यदि आवश्यक हो तो `tar -xzf ./backups/uploads-<STAMP>.tar.gz -C ./data`।
4. **सर्वर दोबारा स्टार्ट करें** और `/api/health`, एडमिन लॉगिन, यूज़र बैलेंस तथा लोगो की जाँच करें।

---

## 6. रिलीज़ व होस्टिंग चेकलिस्ट (`verify karna baaki` नोट सहित)

- **रिवर्स प्रॉक्सी (Nginx / Caddy / Cloud Load Balancer):**
  - `trust proxy = 1` Express में पहले से सेट है; सुनिश्चित करें कि प्रॉक्सी `X-Forwarded-For` और `X-Forwarded-Proto: https` पास करे।
  - SSE स्ट्रीम (`/api/results/stream`) के लिए प्रॉक्सी बफ़रिंग (`proxy_buffering off;`) बंद रखें और लंबा रीड टाइमआउट रखें।
  - अपलोड सीमा कम से कम `10MB` रखें (Express JSON limit `8mb` है)।
- **सिंगल-इंस्टेंस नोट:** क्योंकि डेटाबेस लोकल SQLite WAL (`./data/app.db`) और SSE इन-मेमोरी है, ऐप को **सिंगल राइटर इंस्टेंस + परसिस्टेंट वॉल्यूम** पर चलाएँ। मल्टी-इंस्टेंस हॉरिज़ॉन्टल स्केलिंग की आवश्यकता होने पर PostgreSQL + Redis pub/sub में माइग्रेशन आवश्यक होगा (*verify karna baaki*)।
- **लाइव होस्टिंग प्रदाता विवरण:** *verify karna baaki* (वर्तमान डिप्लॉयमेंट टार्गेट व CI/CD पाइपलाइन की पुष्टि ओनर से करें)।
