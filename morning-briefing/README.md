# Morning Briefing — Setup Guide

A personalized morning email that lands in your inbox at 6am ET every day.
Includes a music recommendation with history, your Google Calendar preview,
your task list from The List, and a songwriter journaling prompt.

---

## What you need before starting

- A [Render](https://render.com) account (sign up free with GitHub)
- A [GitHub](https://github.com) account
- Your Anthropic API key (from console.anthropic.com)
- A Google account (Gmail + Calendar)

---

## Step 1 — Push this code to GitHub

1. Create a new GitHub repository (name it `morning-briefing` or anything you like)
2. Push this folder to it:

```bash
cd morning-briefing
git init
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

---

## Step 2 — Set up Google Cloud (Gmail + Calendar access)

This is the most involved step but you only do it once.

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Click **"New Project"** → name it `morning-briefing` → Create
3. In the left sidebar go to **APIs & Services > Library**
4. Search for and enable **Gmail API**
5. Search for and enable **Google Calendar API**
6. Go to **APIs & Services > OAuth consent screen**
   - Choose **External**
   - Fill in App name (`Morning Briefing`), your email, and save
   - Under **Scopes**, add: `gmail.send` and `calendar.readonly`
   - Under **Test users**, add your Gmail address
7. Go to **APIs & Services > Credentials**
   - Click **Create Credentials > OAuth client ID**
   - Application type: **Desktop app**
   - Name: `morning-briefing-cli`
   - Download the JSON — note the **Client ID** and **Client Secret**

---

## Step 3 — Get your refresh token (run once locally)

Install dependencies and run the token setup script:

```bash
npm install

GOOGLE_CLIENT_ID=your-client-id \
GOOGLE_CLIENT_SECRET=your-client-secret \
npm run setup-token
```

This will:
1. Print a Google authorization URL
2. You open it, authorize access, copy the code shown
3. Paste it back into the terminal
4. It prints your `GOOGLE_REFRESH_TOKEN` — **copy and save it somewhere safe**

---

## Step 4 — Deploy to Render

1. Go to [dashboard.render.com](https://dashboard.render.com)
2. Click **New > Cron Job**
3. Connect your GitHub repo
4. Configure:
   - **Name**: `morning-briefing`
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `node src/generate.js`
   - **Schedule**: `0 11 * * *` (this is 6:00 AM ET — Render uses UTC)
5. Under **Environment Variables**, add all of these:

| Key | Value |
|-----|-------|
| `ANTHROPIC_API_KEY` | Your Anthropic API key |
| `GOOGLE_CLIENT_ID` | From Google Cloud Console |
| `GOOGLE_CLIENT_SECRET` | From Google Cloud Console |
| `GOOGLE_REFRESH_TOKEN` | From Step 3 |
| `FROM_EMAIL` | Your Gmail address |
| `TO_EMAIL` | Your Gmail address (same, sends to yourself) |

6. Click **Save** — Render will deploy and run at 6am ET every morning.

---

## Step 5 — Test it manually

In Render dashboard, click **Trigger Run** to fire it immediately and check logs.
You should see an email land in your inbox within ~30 seconds.

---

## Troubleshooting

**"Invalid grant" error** — Your refresh token expired or was revoked. Re-run `npm run setup-token` locally and update the env var on Render.

**No calendar events showing** — Make sure your Google Cloud app has `calendar.readonly` scope and your account is added as a test user.

**Tasks showing empty** — The List app structure may have changed. Check `mbltasks.netlify.app` and update the scraping logic in `src/generate.js`.

**Email not arriving** — Check your spam folder first. Then check Render logs for errors.

---

## Schedule reference (UTC → ET)

| Render cron | ET time |
|-------------|---------|
| `0 11 * * *` | 6:00 AM ET (standard time) |
| `0 10 * * *` | 6:00 AM ET (daylight saving) |

Render doesn't auto-adjust for DST. You can set it to `0 11 * * *` and it'll arrive at 7am in summer — or update it seasonally.
