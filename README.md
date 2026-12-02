# JK Management

A private, phone-friendly family management system with two areas in one app:

- **Family portal**: Home (what changed, what is due, what needs a decision, next meeting), Projects, Meetings, Registers.
- **Admin workspace**: Priorities (main screen), Finance (creditors, payments, budget, payment planning, cash snapshots), Meetings and updates, Lukoola goat and coffee registers (photo, review, publish), Inventory, Contacts, Users, Activity log, Workbook import and review, Reminders.

Times show in East Africa Time (Africa/Kampala), and money is in UGX.

## How it is hosted (kept simple)

| Part | Where | Holds private data? |
|---|---|---|
| App screens (HTML/JS/CSS) | **GitHub Pages** | No. Code only. |
| Private API: sign-in checks, permissions, records | **Cloudflare Worker** (free plan) | Yes |
| Records (versioned JSON), history, backups, photos | **Cloudflare R2** private bucket | Yes |
| Admin sign-in | Admins pick their name from a list (no password, owner's choice). Optional: Cloudflare Access email codes | |
| Family page | `<site>/family/`: open to anyone with the link, shows only what admins publish | No private data |
| Reminders and daily backup | Worker Cron (every 15 min / daily) | |

Real records never go into GitHub. The repository and the Pages site contain code and **fictional** demo data only. If `JK_API_BASE` is not set, GitHub Pages publishes a clearly labelled **fictional demo** that runs entirely in the browser.

## Quick start (local)

Requires Node 20+. No packages to install.

```bash
npm test               # 27 acceptance tests
npm run dev            # http://localhost:8787  fictional demo data, pick a test account
npm run dev -- --live  # separate private store in .data/live for real records
```

In `--live` mode, admins pick their name at http://localhost:8787/ and the family page is http://localhost:8787/family/.

## Documents

- [docs/SETUP.md](docs/SETUP.md): local setup and project layout
- [docs/DEPLOY.md](docs/DEPLOY.md): GitHub Pages + Cloudflare, step by step
- [docs/OPERATIONS.md](docs/OPERATIONS.md): inviting people, importing the workbook, registers and OCR, reminders, backups and restore
- [docs/OWNER-INPUT.md](docs/OWNER-INPUT.md): decisions still needed from the owner
- [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md): how each acceptance check is verified
