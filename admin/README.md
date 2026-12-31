# NEARVOLT EV admin dashboard (production source)

The V3.0 design, connected to the real NEARVOLT server. It has no data of its own: every figure comes from `/v1/admin/…`, and when the server does not answer it says so. The demonstration in the root of this repository is separate and still uses synthetic data.

**Published to staging only.** Nothing in this folder runs on GitHub Pages: `src/` has to be built, and the build needs the settings below.

## How it works

- **Sign-in:** Google through Firebase Authentication, then a code from an authenticator app. The server checks the address against its `ADMIN_EMAIL`, the staff claim, the staff list, the code, the age of the sign-in and the role on every request. This page decides nothing, holds no list of addresses, and asks for no data before the server has let the account in. A refused account is signed out at once. Passwords work only in `development` builds, for the browser tests.
- **Dangerous steps** ask for a new sign-in when the last one is older than 10 minutes.
- **Session:** kept for one browser tab, ends after 20 minutes without use or at the server's time limit.
- **Live data:** every 8 seconds the page asks the server whether anything was saved. If so, open views read again. The state (Live, Reconnecting, Offline) and the last sync time are always shown.
- **No secrets here.** The Firebase web settings identify the project; they do not give access.

## Work on it

```
npm ci
npm test                                                   # quick checks
NEARVOLT_BACKEND=../../nearvolt-ev-v14-backend npm run test:e2e   # real browser against the real server code
```

The browser test needs the private backend repository, installed with `npm ci`, so it runs on a developer's computer and not in this public repository's checks.

## Settings

| Name | Example | Where |
|---|---|---|
| `ADMIN_ENVIRONMENT` | `staging` or `production` | chosen when deploying |
| `ADMIN_API_URL` | `https://api.example.com` | GitHub environment variable |
| `ADMIN_SITE_URL` | `https://admin.example.com` | GitHub environment variable, for the check after a deploy |
| `ADMIN_FIREBASE_API_KEY`, `ADMIN_FIREBASE_AUTH_DOMAIN`, `ADMIN_FIREBASE_PROJECT_ID`, `ADMIN_FIREBASE_APP_ID` | from Firebase > Project settings > Your apps > Web app | GitHub environment variables |
| `ADMIN_APP_CHECK_SITE_KEY` | reCAPTCHA Enterprise key, optional | GitHub environment variable |
| `FIREBASE_HOSTING_SERVICE_ACCOUNT` | JSON key of an account that may only publish Hosting | GitHub environment **secret** |

Anything outside production shows its name in a bar at the top.

## First set-up

1. Merge and deploy the server version that has `/v1/admin`, and follow its `docs/ADMIN.md`: authenticator codes, first Super Admin.
2. Firebase console: add a Web app, and in Hosting press Get started.
3. Authentication > Settings > Authorised domains: add the dashboard's address if it is not a Firebase one.
4. On the server set `CORS_ORIGINS` to the dashboard's exact address, and `ADMIN_EMAIL` to the addresses that may open it.
5. GitHub > Settings > Environments: make `staging` and `production` with the settings above. Ask for a reviewer on `production`.

Use a separate account for staff work. The Android app cannot ask for an authenticator code, so an account with one can no longer sign in there.

## Staging from your own computer

One command publishes to `nearvolt-ev-v14-staging`, connects `admin-staging.nearvoltev.com` (it prints the DNS records and changes none) and adds the first Super Admin. It needs Git, Node.js 22.12 or newer, and the staging key file. It refuses the key of any other project. Clone the two repositories next to each other as `dashboard` and `backend`, then in `dashboard/admin` run `node scripts/staging.mjs "C:\path\staging-key.json"`.

## Deploy

GitHub > Actions > Deploy admin dashboard > Run workflow. Publish to staging first and try: sign-in with a code, one approval, one support answer, a report. The last step of the workflow checks the published page and the server; run it yourself with `node scripts/smoke.mjs https://dashboard https://api`.

## Roll back

Firebase console > Hosting > Release history > the last good release > Roll back. It takes effect at once. Roll the server back separately, only if the server is at fault. To shut everyone out quickly, empty `CORS_ORIGINS` on the server; the Android app is not affected.
