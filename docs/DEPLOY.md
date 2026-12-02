# Deploying: GitHub Pages + Cloudflare

Expect about an hour the first time. Everything below is on free plans.

## 1. GitHub repository

1. Create a repository (a **private** repository is recommended; the code contains project and herd-owner names) and push this folder:
   ```bash
   git add . && git commit -m "JK Management" && git branch -M main
   git remote add origin https://github.com/<you>/jk-management.git && git push -u origin main
   ```
   `.gitignore` already excludes the workbook, PDFs, `.data/`, backups and secrets.
2. Settings → Pages → Source: **GitHub Actions**. (Pages from a *private* repo needs GitHub Pro/Team. Otherwise use a public repo; it holds no records.)
3. The workflow `.github/workflows/pages.yml` runs the tests, builds `dist/`, scans it for private data (`npm run check:public`), and deploys.
   Until step 3 below is done it publishes the **fictional demo**.

## 2. Cloudflare: storage and API

1. Create a free Cloudflare account. In **R2**, create a bucket named `jk-management-data` (no public access).
2. On your computer: `cd api`, `npx wrangler login`.
3. Edit `api/wrangler.toml`:
   - `APP_ORIGIN` = your Pages address with a trailing slash, e.g. `https://<you>.github.io/jk-management/`
   - `ACCESS_TEAM_DOMAIN`: leave as is unless you switch on email codes (step 3)
4. Secret (never committed): the admin names, comma separated. They appear in the "Who are you?" list.
   ```bash
   npx wrangler secret put ADMIN_NAMES      # e.g. Name1,Name2,Name3,Name4
   ```
   `wrangler.toml` already sets `AUTH_MODE = "open"` (pick your name, no password) and `FAMILY_PUBLIC = "yes"` (family page open to anyone with the link).
5. `npx wrangler deploy`. Note the Worker URL, e.g. `https://jk-management-api.<account>.workers.dev`.

## 3. Cloudflare Access (optional: only if you later want email codes for admins)

Skip this while `AUTH_MODE = "open"`. To switch to email codes, set `AUTH_MODE = "access"`, add the secrets `ACCESS_AUD` and `BOOTSTRAP_ADMIN_EMAILS`, and:


1. Zero Trust dashboard → choose a team name (this gives `<team>.cloudflareaccess.com`).
2. Settings → Authentication → enable **One-time PIN** (codes sent by email; no email setup needed on our side).
3. Access → Applications → Add → **Self-hosted**:
   - Domain: the Worker hostname, **path `auth/login`** only (the rest of the API checks its own session tokens).
   - Policy: *Allow*, Include **Emails**: the invited people's addresses. Keep this list in step with **Users** in the app, or use "Everyone" with One-time PIN and rely on the app's invitation list, which the Worker enforces either way.
   - Copy the **Application Audience (AUD) tag** into the `ACCESS_AUD` secret.

## 4. Point the app at the API

GitHub → Settings → Secrets and variables → Actions → **Variables** → New variable
`JK_API_BASE` = your Worker URL. Re-run the Pages workflow. The site now signs people in, and the demo banner disappears.

## 5. The two links

- **Admin workspace**: `https://<you>.github.io/jk-management/`. Choose your name, then Continue. The first visit creates the admins from `ADMIN_NAMES`.
- **Family page**: `https://<you>.github.io/jk-management/family/`. Share this link with the family (e.g. on WhatsApp). No sign-in; it shows only what admins publish or share.

Note: with name-only sign-in, anyone who has the admin link can pick any name. Keep the admin link among the admins. To add protection later, switch to `AUTH_MODE = "access"` (step 3).

## What runs where

- Reminders: Cron `*/15 * * * *` creates in-app notifications.
- Backup: Cron `0 1 * * *` (04:00 EAT) copies `data/*` to `backups/<date>/` in R2.
- No email or WhatsApp messages are sent.
