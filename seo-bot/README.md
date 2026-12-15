# seo-bot

Standalone service that creates social media posts (caption, description, hashtags and a banner image) for internship opportunities and festival wishes. n8n schedules it, a Telegram bot asks the admin to approve, and approved posts go live on Facebook and Instagram.

It lives next to `frontend/` and `backend/` and shares no code with them. Nothing outside this folder is changed.

```
project-root/
  frontend/
  backend/
  seo-bot/        <- this folder
    src/          server, banner renderer, content builder
    data/         festivals.json, internships.json (queue), drafts.json (runtime)
    n8n/          two importable workflows
    docs/         N8N_GUIDE.md  (step-by-step go-live guide)
    PROMPT.md     reusable AI prompt for this feature
```

## Quick start

```bash
cd seo-bot
npm install
cp .env.example .env     # set SEO_BOT_API_KEY, BRAND_NAME, BRAND_URL, APPLY_URL
npm start
npm test                 # optional smoke test
```

Then follow **docs/N8N_GUIDE.md** to connect Telegram, n8n and social media.

## What a banner contains

- Company name (hiring company on internship banners, your brand on both)
- Website URL
- Apply link
- A wish (festival greeting, or "Best wishes for your career!")

## API summary

Everything under `/api` needs the header `x-api-key`. `/health` and `/banners/*.png` are public.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/drafts/next` | Auto-pick festival of the day, else next queued internship; returns `{draft, reason}` |
| POST | `/api/drafts/internship` | Create an internship draft from a JSON body |
| POST | `/api/drafts/festival` | Create a festival draft |
| GET | `/api/drafts`, `/api/drafts/:id` | List or read drafts |
| POST | `/api/drafts/:id/status` | `approved`, `rejected`, `published`, `failed` |
| GET/POST | `/api/internships` | Read or add to the internship queue |
| GET | `/api/festivals`, `/api/festivals/upcoming?days=7` | Festival calendar |

A draft's `posts` object holds ready-to-publish text (with hashtags) for `instagram`, `facebook`, `linkedin` and `x`.

## Notes

- Festival dates marked `"approx": true` in `data/festivals.json` follow the lunar calendar. Verify them yearly.
- Instagram and Facebook must be able to download the banner, so `PUBLIC_BASE_URL` must be a public HTTPS address when posting for real.
