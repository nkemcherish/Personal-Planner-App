# The Ledger — Personal Planner

A calm, mobile-first planner built around three habits (running, reading, meditation)
plus a full daily schedule, weekly review, calendar, and insights.

Data is stored in your browser's `localStorage` — private to your device, no backend,
no account. Clearing your browser's site data will erase it, so consider exporting a
backup periodically (an export/import feature can be added on request).

## Run it locally

```bash
npm install
npm run dev
```

Opens at `http://localhost:5173`.

## Push to GitHub

From inside this project folder:

```bash
git init
git add .
git commit -m "Initial commit: The Ledger planner"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo-name>.git
git push -u origin main
```

(Create the empty repo on GitHub first at github.com/new — don't initialize it with a
README there, since this folder already has one.)

## Deploy it live

Pick one:

### Option A — Vercel or Netlify (recommended, easiest)
1. Push this repo to GitHub (above).
2. Go to vercel.com or netlify.com, sign in with GitHub, click "Import Project," and
   select this repo.
3. Framework preset: Vite. Build command: `npm run build`. Output directory: `dist`.
4. Deploy — you'll get a live URL in about a minute, and it auto-redeploys on every
   push to `main`.

### Option B — GitHub Pages
1. Install the deploy helper (already in package.json): `npm install`
2. In `vite.config.js`, uncomment the `base: "/<repo-name>/"` line and set
   `<repo-name>` to your actual GitHub repo name (skip this step if deploying to a
   `<username>.github.io` user/org site instead of a project site).
3. Run:
   ```bash
   npm run deploy
   ```
   This builds the app and pushes the `dist` folder to a `gh-pages` branch.
4. On GitHub: repo → Settings → Pages → set source to the `gh-pages` branch.
5. Your site will be live at `https://<your-username>.github.io/<repo-name>/`
   within a minute or two.

## Notes

- Storage is per-browser, per-device. Opening the site on your phone will start with
  an empty planner unless you add sync (e.g., swap localStorage for a small backend
  like Supabase, or add manual export/import).
- All styling is inline + Tailwind utility classes; fonts load from Google Fonts via
  the `@import` in `App.jsx`.
