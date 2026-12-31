# Uploading & Deploying Bliss on Hostinger (Node.js Web App)

Bliss is a full-stack React + Express + Firebase application (`server.ts` + `dist/`). Follow this checklist to upload and run it on **Hostinger Node.js Web Apps** (or a Hostinger VPS with Node.js 22+).

## 1. Prepare Your Upload Package
If uploading via Hostinger File Manager (ZIP) or Git:
- **Important**: Zip the **contents inside** the project folder so `package.json` and `server.js` sit directly at the root of the archive (not nested inside an extra outer folder).
- **Include**: `package.json`, `server.ts`, `server.js`, `index.html`, `firebase-applet-config.json`, `vite.config.ts`, `tsconfig.json`, `src/`, `public/`, and `.env.example`.
- **Exclude**: `node_modules/`, `.bliss-data/` (unless migrating local preview data), and any local `.env` files (Hostinger installs `node_modules` automatically and manages environment variables in hPanel).

## 2. Hostinger Node.js App Configuration
In **Hostinger hPanel > Websites > Node.js** (or **Deployments > Settings**):
- **Framework preset**: **`Express`** (**CRITICAL**: Do **NOT** select `Vite` or `React`—those deploy only static files from `dist/` and never start the Node.js server, which causes `/api/*` calls to return HTML and Admin Login, catalog updates, and orders to fail)
- **Node version**: `22.x` (`>=22.12.0` declared in `package.json` `"engines"`)
- **Package manager**: `npm`
- **Entry file**: `server.js` (or Start command `node server.js`)
- **Build Command**: `npm run build`
- **Output directory**: Leave blank / do not configure a static output folder (Express serves `dist/` automatically)
- **Health Check Path**: `/api/health`
- **Quick Verification**: After deploying, open `https://blisskart.in/api/health` in your browser. It MUST return JSON (`{"status":"ok","service":"bliss-store",...}`), NOT an HTML webpage.

## 3. Environment Variables in Hostinger hPanel
Add these keys in Hostinger's **Environment Variables** section (refer to `.env.example`):
- `NODE_ENV=production`
- `APP_URL=https://blisskart.in` (replace with your live Hostinger domain)
- `PAYMENT_SIGNING_SECRET=<random-64-char-hex-string>` (generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
- `ADMIN_USERNAME` and `ADMIN_PASSWORD` (for Store Admin Dashboard login; if omitted, the Admin Dashboard shows a one-time setup form on first visit)

> Important: Whenever you add or edit Environment Variables in Hostinger hPanel, click **Redeploy** on your Node.js app so the running server restarts and loads the updated variables.
- **Contact Form Email (Hostinger SMTP)**:
  - `SMTP_HOST=smtp.hostinger.com`
  - `SMTP_PORT=465`
  - `SMTP_SECURE=true`
  - `SMTP_USER=support@blisskart.in`
  - `SMTP_PASS=<your-support-mailbox-password>`
  - `SMTP_FROM=Bliss Support <support@blisskart.in>`
  - `CONTACT_RECIPIENT_EMAIL=support@blisskart.in`
- Optional **Chat with Bliss** key: `GEMINI_API_KEY`
- Optional live payment keys: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `STRIPE_SECRET_KEY`
- Optional persistent data path: `BLISS_DATA_DIR` (defaults to `.bliss-data/` inside the app folder; set an external writable folder path on Hostinger if your deploy workflow replaces the app folder on updates so products, uploaded images, and orders persist)

> Note: Hostinger injects `PORT` automatically (`server.ts` reads `process.env.PORT` and defaults to `3000`).

## 4. Firebase Console Setup (Required for Cloud Product Sync, Accounts & Password Resets)
Open [Firebase Console](https://console.firebase.google.com/project/blisskart-422b4):
1. **Enable Email/Password & Google Login**: Go to **Authentication > Sign-in method** and ensure **Email/Password** and **Google** are both **Enabled** (Google Sign-In is required for Cloud Product Sync with `pmcblissproduct@gmail.com`; Email/Password is required for customer email login, sign-up, and forgot-password reset links).
2. **Verify Authorized Domains**: Go to **Authentication > Settings > Authorized domains** and confirm your live Hostinger domain (`blisskart.in` and `www.blisskart.in`) is listed.
3. **Publish Firestore Security Rules**: In **Firestore Database** (with `ai-studio-7e33002d-9e2d-4092-b033-797e0eec654f` selected in the Database dropdown), open the **Security** tab and paste/publish the contents of `firestore.rules`.
4. **Keep Products & Categories Synced Across Redeploys**: Sign into `/admin`, click **Connect Cloud Sync (Google)** with `pmcblissproduct@gmail.com`, and add/manage products and categories there—everything saves directly to Firestore and automatically syncs across Preview, Hostinger, and every future deployment. For uploaded image files (`/api/uploads/...`) and orders, set `BLISS_DATA_DIR` to a folder outside the app deploy directory (or paste a public `https://` image URL).

## 5. White-Label Customer Emails (Remove "AI Studio" & Default Sender)
To make password reset and verification emails show only **Bliss** and your own domain:
1. **Change App Name in Emails**: Open **Firebase Console > Project Settings (gear icon) > General > Public settings**, and set **Public-facing name** to `Bliss`.
2. **Use Your Own Domain in Reset Links**: Go to **Authentication > Templates > Password reset** (and **Email address verification**), click the edit pencil, click **Customize action URL**, and enter `https://blisskart.in/` (your Bliss website handles `?mode=resetPassword&oobCode=...` and `?mode=verifyEmail&oobCode=...` directly).
3. **Send Emails From Your Domain (Optional)**: Go to **Authentication > Templates > SMTP settings**, enable **SMTP**, and enter your Hostinger email credentials (e.g. `support@blisskart.in`, Host `smtp.hostinger.com`, Port `465`).

