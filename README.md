# Depioro: AI marketing app for local businesses

Depioro helps local businesses (shops, restaurants, salons, clinics, guest houses…) get more customers from **Google Maps, Facebook, Instagram and WhatsApp**, mostly on autopilot:

| Feature | What it does |
|---|---|
| **Marketing home** | Marketing score, next AI post (Accept / Reject), social calendar, performance (views, leads, Google views/calls), competitors, weekly Growth actions |
| **Review Replies** | All Google reviews in one inbox, reply with AI (posted on Google when connected), auto-reply to good reviews, review trend, "Ask for reviews" on WhatsApp |
| **AI Post** | AI content agent plans a post for every day (festivals, products, greetings, tips) with a 1080×1080 poster; approve and it posts to Facebook + Instagram |
| **Google Post / Google Media** | Keyword-rich updates and photos for the Google Business Profile, on a schedule |
| **Google Score / Competitors / Keywords** | Profile health check with AI action plan, nearby competitors (within / beyond 5 km), Google Maps keyword ranks |
| **WhatsApp Marketing & Customers** | Contact list with tags and bulk import, offers and festival wishes on WhatsApp, poster maker |
| **Website** | A simple website with products, prices and WhatsApp ordering (+ QR code) |
| **AI Assistant** | Ask anything about your marketing in Hinglish, Hindi or English |
| **Daily WhatsApp report** | Every morning: score, reviews to reply, posts to approve, website visits, festivals |

**Business tools (optional, off by default):** the earlier khata / udhaar, GST billing, GST reports and payment-reminder automation are still in the code. Turn them back on with `VITE_BUSINESS_TOOLS=true` in `web/.env` and `EXPO_PUBLIC_BUSINESS_TOOLS=true` for the mobile app.

## Project layout

```
depioro26/
├── server/   API: Node.js + Express 5 + Prisma 6 + PostgreSQL
│   ├── prisma/schema.prisma   database tables
│   ├── prisma/seed.ts         demo data (Sharma Kirana Store)
│   └── src/
│       ├── routes/            auth, business, customers, products, invoices, orders, public, marketing, reports
│       ├── services/          automation engine, khata ledger, message templates, notify (logs every message)
│       └── providers/         WhatsApp (Meta Cloud API), voice (Twilio), SMS (Twilio). Each has a "mock" test mode
├── web/      Web app: React 19 + Vite + Tailwind CSS 4 (owner dashboard + customer-facing store/bill/pay pages)
└── mobile/   Mobile app: Expo SDK 58 (React Native) for Android and iOS
```

All money is stored in **paise** (₹1 = 100) to avoid rounding errors.

## Run it locally

You need Node.js 20+ and PostgreSQL.

```bash
npm install                      # root helper (concurrently)
npm run setup                    # installs server/web/mobile, creates tables, loads demo data
npm run dev                      # API on :4000 and web app on :5173
```

Open http://localhost:5173 and log in with the demo mobile **9999999999**. In development the OTP is shown on screen (no SMS is sent).

`server/.env` holds the settings (copy from `server/.env.example`). The main one is `DATABASE_URL`.

### Mobile app

```bash
npm run dev:mobile               # starts Expo
```

- **On your phone:** install **Expo Go** from the Play Store / App Store, keep the phone on the same Wi-Fi as your computer, and scan the QR code. The app finds the API on your computer automatically.
- **In the browser:** press `w` in the Expo terminal (opens http://localhost:8081).
- **Android emulator:** press `a`. **iOS simulator:** press `i` (needs Xcode).
- For a deployed API, set `EXPO_PUBLIC_API_URL=https://api.yourdomain.com/api` before starting Expo or building.

## Test mode vs live

Out of the box, WhatsApp, calls and SMS run in **mock** mode: every message is saved to the message log (Automation page) and printed in the server console, but nothing is actually sent. This lets you try everything safely.

**Free option that works today:** buttons like *Remind via my WhatsApp* and *Share on WhatsApp* open the owner's own WhatsApp with the message pre-filled (wa.me links). No API keys needed.

### Go live with WhatsApp automation (Meta WhatsApp Business Cloud API)

1. Create a Meta Business account and a WhatsApp Business app at developers.facebook.com.
2. Get a permanent access token and the phone number ID.
3. Create and get approval for a message template with one body variable `{{1}}` (Meta requires templates for business-initiated messages such as reminders and broadcasts).
4. In `server/.env`:
   ```
   WHATSAPP_PROVIDER=meta
   WHATSAPP_TOKEN=...
   WHATSAPP_PHONE_NUMBER_ID=...
   WHATSAPP_TEMPLATE_NAME=your_template_name
   WHATSAPP_TEMPLATE_LANG=en
   ```

### WhatsApp login OTP (instead of SMS)

1. Finish the WhatsApp Cloud API steps above (`WHATSAPP_PROVIDER=meta`, token, phone number ID).
2. In WhatsApp Manager → Message templates → Create template, pick category **Authentication**, name it `depioro_login_otp`, language English, and add the **Copy code** button. Meta writes the text ("*{{1}} is your verification code.*"); submit it. Authentication templates are usually approved within minutes.
3. In `server/.env`:
   ```
   OTP_CHANNEL=whatsapp
   WHATSAPP_OTP_TEMPLATE=depioro_login_otp
   WHATSAPP_OTP_TEMPLATE_LANG=en
   ```
4. Restart the API. The login screen now says "code sent on WhatsApp". With `WHATSAPP_PROVIDER=mock` the OTP is printed in the server log (and shown on screen in development).

Meta charges per authentication message (India: roughly ₹0.13–0.15 each). The owner's number must be on WhatsApp.

### Go live with automated calls and OTP SMS (Twilio)

```
VOICE_PROVIDER=twilio
SMS_PROVIDER=twilio
TWILIO_ACCOUNT_SID=...
TWILIO_AUTH_TOKEN=...
TWILIO_FROM_NUMBER=+1...
```

Calls read the reminder in Hindi (Amazon Polly "Aditi" voice) twice. For Indian numbers at scale, an Indian provider such as Exotel or Knowlarity is usually cheaper; add it as another class in `server/src/providers/voice.ts`.

**Compliance (India):** commercial SMS needs DLT registration, promotional calls/messages must respect TRAI DND rules, and customers should have opted in to marketing messages. Reminder calls only run from 9 AM to 8 PM IST.

## Depioro AI (Groq or Claude)

**Free option: Groq.** Create a key at console.groq.com/keys and set `GROQ_API_KEY=` in `server/.env`, then restart the API. Depioro AI then runs on `openai/gpt-oss-120b` (change it with `AI_MODEL`). Every AI feature works the same way; answers are checked against the same JSON schemas and retried if the model returns something invalid. Free-tier rate limits apply, so heavy use can return "AI is busy, try again in a minute".

`AI_PROVIDER=auto` (default) picks Claude when `ANTHROPIC_API_KEY` is set, otherwise Groq when `GROQ_API_KEY` is set, otherwise test mode. Set `AI_PROVIDER=groq` or `claude` to force one.

**Paid option: Claude.** Depioro AI uses Anthropic's Claude (`claude-opus-5-5` by default) through the official `@anthropic-ai/sdk`, with structured outputs so every answer comes back as validated JSON. Server-side refusal fallback is enabled (`fallbacks: "default"`): if a safety classifier declines a request, the API retries it on a suitable fallback model within the same call.

- **Turn it on:** create an API key at console.anthropic.com and set `ANTHROPIC_API_KEY=` in `server/.env`, then restart the API. Without a key everything still works in **test mode** with built-in templates.
- **Cost control:** each business is limited to `AI_MAX_CALLS_PER_HOUR` AI calls (default 60). `AI_MODEL` switches the model.
- **Honest marketing:** prompts tell the AI never to invent discounts or prices, and never to suggest fake reviews.
- **Google live data:** set `GOOGLE_PLACES_API_KEY` (Google Cloud, "Places API (New)") to search the listing and pull rating, reviews, photos and hours automatically.
- **Facebook / Instagram:** set `SOCIAL_PROVIDER=meta` and a public `PUBLIC_API_URL` (Instagram downloads the poster from it); each business enters its Page ID, Instagram account ID and Page access token in Depioro AI → AI Settings. The token is stored on the server and never sent back to the app.
- Festival dates for 2026–27 follow common Hindu calendars; Eid dates depend on moon sighting and are marked approximate. Update `server/src/lib/festivals.ts` each year.

## Google Business Profile connection (phase 2)

With the connection, Depioro posts **review replies, Google updates and photos directly on the shop's Google listing**, syncs **all** reviews (not just 5), can **auto-reply to good reviews**, and shows **Google views, calls and direction requests** on the home screen. Without it, those features run in test mode.

One-time setup by the app owner:

1. **Google Cloud project:** console.cloud.google.com → new project.
2. **Enable APIs:** "My Business Account Management API", "My Business Business Information API", "Google My Business API" (reviews, posts, photos) and "Business Profile Performance API".
3. **Request API access:** Google only allows these APIs after approval. Submit the Business Profile API access request form for your project (search "Business Profile APIs prerequisites"). Until approved, calls fail with a quota/permission error.
4. **OAuth consent screen:** External, app name "Depioro", add the scope `https://www.googleapis.com/auth/business.manage`. While in "Testing", add your Google account as a test user; publish/verify it before onboarding other businesses.
5. **OAuth client:** Credentials → Create credentials → OAuth client ID → Web application. Authorized redirect URI: `https://<your-api-domain>/api/google/oauth/callback` (for local testing `http://localhost:4000/api/google/oauth/callback`).
6. **server/.env:** set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `PUBLIC_API_URL` (public **https** URL; Google downloads photos from it), then restart the API.
7. **Each shop owner:** Depioro AI → Settings → **Connect with Google** → sign in with the account that manages the Google Maps listing → pick the location.

Security: the Google refresh token is encrypted (AES-256-GCM) before it is stored and is never sent to the apps. Disconnecting revokes it at Google.

## How the automation works

- A scheduler (`AUTOMATION_CRON`, default every 15 min) sends scheduled campaigns and runs the **payment reminder** rule between 9 AM and 8 PM IST.
- Reminder rule settings (Automation page): minimum due, remind every N days, first channel (WhatsApp or call), and *call after N reminders*. A payment resets the counter.
- Event rules fire instantly: new bill → WhatsApp bill link, payment → thank-you receipt, online order → customer update + owner alert, stock below alert level → owner alert.

## Deploying to production

In production one server runs the API **and** serves the built web app on the same address. The `Dockerfile` builds both, and on every start it applies new database migrations (`prisma migrate deploy`) before the server starts.

### Render (set up in `render.yaml`)

1. Render dashboard → **New → Blueprint** → connect GitHub → pick this repo → **Apply**. This creates the `depioro` web service (Singapore, always on), a 1 GB disk for poster images (`/data`) and the `depioro-db` Postgres database. `JWT_SECRET` is generated for you.
2. Custom domain `app.depioro9.in`: at your domain provider add a **CNAME** record `app` → `depioro.onrender.com` (the service's own address), remove any AAAA record for `app`, then click **Verify** in the service's *Settings → Custom Domains*. HTTPS is set up automatically.
3. Add keys in the service's **Environment** tab as you get them (each change redeploys): `ANTHROPIC_API_KEY` (real AI), `GOOGLE_PLACES_API_KEY`, `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `SOCIAL_PROVIDER=meta`, `WHATSAPP_*`, `SMS_PROVIDER=twilio` + `TWILIO_*`. See `server/.env.example` for the full list.
4. Every push to `main` deploys automatically.

**Login before an SMS provider is set:** with `SMS_PROVIDER=mock`, OTPs are not sent by SMS and are not shown in the app (production). They appear only in the service **Logs** (`[sms:mock] … is your Depioro login OTP`), so only the team can log in. Set up an SMS provider before inviting customers; Indian SMS needs DLT registration.

### Any other host

- `docker build -t depioro .` and run the image with `DATABASE_URL`, a random `JWT_SECRET` (`openssl rand -hex 32`), `WEB_URL` (your address, used in share links and Google sign-in) and `UPLOAD_DIR` on a persistent disk. The container listens on `PORT` (default 4000) and has a health check at `/api/health`.
- Without Docker: `npm run build`, then `npm --prefix server run start:prod`.

### Database changes

The schema is versioned in `server/prisma/migrations`. After changing `schema.prisma`, run `npm --prefix server run db:migrate -- --name <what-changed>` and commit the new migration folder; production applies it on the next deploy.

### Mobile

Use EAS Build (`npx eas-cli@latest build`) with `EXPO_PUBLIC_API_URL=https://app.depioro9.in/api` to make Play Store / App Store builds.

## API overview

All routes are under `/api`. Logged-in routes need `Authorization: Bearer <token>`.

| Area | Routes |
|---|---|
| Auth | `POST /auth/otp/request`, `POST /auth/otp/verify`, `GET /auth/me` |
| Business | `POST /business` (onboarding), `GET/PUT /business` |
| Khata | `GET/POST /customers`, `GET/PUT/DELETE /customers/:id`, `POST /customers/:id/entries`, `POST /customers/:id/remind` |
| Products | `GET/POST /products`, `PUT/DELETE /products/:id` |
| Bills | `GET/POST /invoices`, `GET /invoices/:id`, `POST /invoices/:id/payments`, `/cancel`, `/send` |
| Orders | `GET /orders`, `PUT /orders/:id/status`, `POST /orders/:id/invoice` |
| Marketing | `GET/POST /campaigns`, `POST /campaigns/preview`, `POST /campaigns/:id/send` |
| Automation | `GET /automations`, `PUT /automations/:type`, `POST /automations/PAYMENT_REMINDER/run`, `GET /messages` |
| Reports | `GET /reports/dashboard`, `GET /reports/gst?month=YYYY-MM` |
| Public | `GET /public/store/:slug`, `POST /public/store/:slug/orders`, `GET /public/invoices/:id`, `GET /public/pay/:id` |
| Google connection | `GET /google/status`, `POST /google/connect`, `GET /google/oauth/callback`, `GET /google/locations`, `POST /google/location`, `POST /google/disconnect`, `GET /ai/google-insights`, `POST /ai/reviews/:id/post-reply` |
| Depioro AI | `GET /ai/status`, `GET /ai/festivals`, `POST /ai/posts/generate`, `GET/POST /ai/posts`, `PUT/DELETE /ai/posts/:id`, `POST /ai/posts/:id/image`, `POST /ai/posts/:id/publish`, `PUT /ai/social`, `GET /ai/google`, `POST /ai/google/search`, `POST /ai/google/audit`, `POST /ai/google/replies`, `GET/POST/DELETE /ai/chat` |
