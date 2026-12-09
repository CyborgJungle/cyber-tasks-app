# Cyber Tasks

A mobile-first task and project board app: boards with colour-coded groups, tasks with typed columns, four views, subtasks, comments, automations and board sharing. It installs on your phone's home screen like a native app.

![Cyber Tasks on a laptop and a phone: a board in Kanban view, and all boards on the phone](docs/screenshot.jpg)

**Live:** [cyber-tasks-tan.vercel.app](https://cyber-tasks-tan.vercel.app) (sign in with Google) · **Stack:** Next.js 15, React 19, Tailwind CSS 4, Auth.js, Drizzle ORM, Neon Postgres, Vercel

## What it does

- **Boards, groups and tasks.** Each board has colour-coded groups (like "This sprint" and "Backlog") and tasks with typed columns: status, person, date, timeline, priority, text, number, multi-select and rating. Status and priority labels can be renamed and recoloured.
- **Four views of the same board:** Table, Kanban, Timeline and Summary (counts of tasks, done, overdue and stuck, plus status per group).
- **Subtasks and updates.** Break a task into subtasks with their own columns, and leave updates (comments) on a task.
- **Open tasks.** One list of every open task across your boards, with its due date, status and owner.
- **Automations.** "When this happens, if this is true, then do that" rules per board, with ready-made recipes such as *Remind two days before the deadline*, *Complete a task when its subtasks are done*, *Flag stuck work* and *Weekly recurring task*. Automations can also send in-app notifications.
- **Sharing.** Invite people to a board by e-mail. They get access the first time they sign in.
- **Made for the phone.** Compact task rows, a bottom tab bar, press-and-hold to reorder, installable as an app (PWA) with an offline page, and a prompt to reload when a new version is live.
- Filters, sorting, search, bulk edit, archive, and light and dark mode.

On a laptop the same app gets a sidebar with every board, and room for the Timeline and Summary views:

![Timeline view on desktop: tasks as markers on their due dates, grouped by sprint](docs/desktop-timeline.jpg)

![Summary view on desktop: task counts, status per group, open tasks per person and what's due soon](docs/desktop-summary.jpg)

I built it because I wanted a work-management tool in the style of the big project-management apps, but fast and pleasant on a phone, and fully my own.

## How it's built

```
 Phone / laptop ──► Next.js on Vercel (App Router, server actions)
                      ├─► Auth.js (Google sign-in)
                      ├─► Drizzle ORM ──► Neon Postgres
                      └─► Vercel Cron ──► /api/cron/automations (daily scheduled rules)
                                      └─► /api/health (keeps the database active)
```

- All reads and writes go through server actions (`src/app/actions.ts`), which check that you are a member of the board before touching it.
- The schema lives in `src/db/schema.ts`. Migrations are generated into `drizzle/` and run automatically during `npm run build`.
- Automations run right after the change that triggers them. Time-based rules (due dates, weekly tasks) run from a daily Vercel Cron job.
- Without a database URL, local development uses an embedded Postgres (PGlite) in `./.pglite`, so you can run it without any accounts.

## Run it locally

```bash
npm install
cp .env.example .env.local   # set AUTH_SECRET (openssl rand -base64 32); keep ENABLE_DEV_LOGIN=1
npm run dev
```

Open http://localhost:3000. With `ENABLE_DEV_LOGIN=1` the login page shows a local dev login, so you don't need Google credentials. To use Google locally, add `http://localhost:3000/api/auth/callback/google` as a redirect URI.

## Deploy your own (Vercel)

1. **Import** the repo in Vercel.
2. **Database:** Vercel → your project → **Storage** → **Create Database** → **Neon**, and connect it to all environments. This sets `DATABASE_URL`. The functions run in Frankfurt (`fra1`, see `vercel.json`), so pick a Neon region close to that, or change both.
3. **Google OAuth client:** [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials) → *Create credentials* → *OAuth client ID* → *Web application*.
   - Authorized JavaScript origin: `https://<your-domain>`
   - Authorized redirect URI: `https://<your-domain>/api/auth/callback/google`
4. **Environment variables** (Production and Preview):
   - `AUTH_SECRET`: `openssl rand -base64 32`
   - `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`: from step 3
   - `CRON_SECRET` (optional): Vercel sends it to the automations cron route, and other callers are refused
5. **Redeploy.** Until everything is in place, the login page shows a setup checklist.

## Schema changes

Edit `src/db/schema.ts`, run `npm run db:generate` and commit the new SQL in `drizzle/`. It is applied on the next deploy.

## About

A personal project by [CyborgJungle](https://github.com/CyborgJungle), hosted on [Vercel](https://vercel.com). It is shared as part of my portfolio: feel free to copy it and make it your own.

## License

MIT, see [LICENSE](LICENSE).
