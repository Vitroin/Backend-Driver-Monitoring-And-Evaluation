# Online deployment

| Part | Where |
|---|---|
| Web app, real API | https://sahi-eg.vercel.app (Vercel project `sahi-eg`, `CONFIGURATION=online`) |
| Web app, demo data | https://sahi-eg-demo.vercel.app (Vercel project `sahi-eg-demo`, `CONFIGURATION=production`) |
| This API | https://api-production-99669000.up.railway.app (Railway project `sahi`, service `api`) |
| AI service | Railway service `ai`, reachable only inside the project |
| MongoDB, Redis | Railway services `mongo` (from `deploy/mongo`) and `Redis`, only inside the project, each with a volume |

All settings are variables of the Railway services. Nothing is deployed from GitHub: a push changes nothing online.

## Deploy a new version

```bash
npx @railway/cli link          # once per repo: project sahi, service api (or ai)
npx @railway/cli up            # in this repo, or in Backend-Fastapi for `ai`

npx vercel link                # once, in Frontend: project sahi-eg
npx vercel deploy --prod
```

## Good to know

- The web app calls the API directly. `APP_CLIENT_URL` is the only origin a browser may call it from.
- `TRUSTED_PROXIES=2`: Railway sends `X-Forwarded-For: <visitor>, <its own edge>` and drops what the visitor sent.
- The API's address is also in the Frontend: `src/environments/environment.online.ts`.
- **No email is sent.** Railway blocks SMTP on this plan (ports 465 and 587 time out, 2026-12-29). Invitations and forgotten
  passwords don't work until the plan changes or the API sends through a mail service's HTTP API.
- MongoDB has no backups yet.
