# Prompt: SEO / Social Media Bot with n8n + Telegram approval

Copy everything inside the box below into your AI coding assistant (Claude Code, Cursor, etc.) when you want to rebuild, extend or port this feature. It is written so the assistant does not modify any existing code.

---

```text
ROLE
You are a senior Node.js engineer and automation specialist (n8n, Telegram Bot API, Meta Graph API).

CONTEXT
My project root contains two existing folders: `frontend/` and `backend/`.
I want a NEW, standalone folder `seo-bot/` at the same level as them.

HARD CONSTRAINTS
1. Do NOT modify, rename, move or delete any file in `frontend/`, `backend/` or any other existing path. Only create files inside `seo-bot/`.
2. seo-bot must run on its own (its own package.json, port, and .env). No shared imports with frontend/backend.
3. Never hard-code secrets. Use `.env` with a committed `.env.example`.
4. Keep dependencies minimal (Node built-in `http` and `fetch`; `sharp` for images).

GOAL
Automate social media marketing for an internship portal:
- Post internship opportunities and festival wishes with a ready caption, description and hashtags.
- Every post gets a generated banner image (1080x1080 PNG).
- n8n orchestrates everything. Nothing goes live without human approval on Telegram.

FLOW
1. n8n schedule (daily 9 AM, Asia/Kolkata) calls seo-bot `POST /api/drafts/next`.
2. seo-bot picks: today's festival if one exists, otherwise the next unposted internship from a queue.
3. seo-bot generates platform-specific captions (Instagram, Facebook, LinkedIn, X<=280 chars) with hashtags, and renders the banner.
4. n8n sends the banner + caption to the admin on Telegram with inline buttons: Approve & Post / Reject (callback_data `approve:<id>` / `reject:<id>`).
5. A second n8n workflow (Telegram Trigger, callback_query):
   - ignores taps from anyone other than the admin chat ID;
   - re-reads the draft and refuses if it is no longer `pending` (prevents double posting);
   - Approve: post to Facebook Page and Instagram (Graph API), then report per-platform success/failure to the admin and store the result;
   - Reject: mark rejected and tell the admin.

BANNER REQUIREMENTS
Every banner must show: company name, website URL, apply link, and a wish.
- Internship banner: "INTERNSHIP OPPORTUNITY", role, hiring company, location/stipend/duration/deadline (only those provided), a prominent APPLY button with the link, brand name, website, "Best wishes for your career!".
- Festival banner: "Happy <Festival>!", a wish message, and a brand card with company name, website and apply link. Per-festival colour themes.
- Escape all text for SVG. Wrap long text. Shrink font so long URLs fit. Render SVG to PNG with sharp.

API (all under /api require header x-api-key; /banners/*.png and /health are public)
- GET  /health
- GET  /banners/<id>.png
- GET  /api/festivals, GET /api/festivals/upcoming?days=N
- GET/POST /api/internships            (queue)
- POST /api/drafts/next                (auto-pick, body {leadDays})
- POST /api/drafts/internship, POST /api/drafts/festival
- GET  /api/drafts, GET /api/drafts/:id
- POST /api/drafts/:id/status          (pending->approved|rejected, approved->published|failed|rejected; others 409)

DATA
- `data/festivals.json`: Indian festivals and national days with id, name, date, theme, wish, approx flag.
- `data/internships.json`: queue with `posted` flag.
- `data/drafts.json`: runtime store, written atomically (temp file + rename).

DELIVERABLES
- seo-bot source (config, store, content, banner, festivals, service, server).
- Two importable n8n workflow JSON files in `seo-bot/n8n/`.
- `seo-bot/docs/N8N_GUIDE.md`: beginner step-by-step guide to go live (bot server, public URL/tunnel, BotFather and chat ID, n8n install with WEBHOOK_URL, credentials, import, Meta tokens, testing, activation, troubleshooting).
- `seo-bot/README.md`, `.env.example`, `.gitignore`.
- A smoke test (`npm test`) that runs the server on a temp port against a COPY of the data and checks auth, validation, banner output, status transitions, queue behaviour and path traversal.

QUALITY BAR
- Constant-time API key comparison, body size limit, filename whitelist for banners.
- Clear error messages and proper HTTP codes (400, 401, 404, 409, 413).
- After building, run the smoke test and LOOK at the generated banners; fix any text overflow before reporting done.
- Finish with a short summary: files created, how to run, and anything that could not be tested.
```

---

## Handy follow-up prompts

**Add LinkedIn and X posting**
```text
Extend seo-bot/n8n/workflow-2-approve-and-publish.json (do not touch any other folder): after "Instagram: Publish", add LinkedIn (image post using the banner binary) and X nodes using draft.posts.linkedin and draft.posts.x. Each must use onError: continueRegularOutput and be included in the "Summarize Results" node.
```

**Auto-fill internships from my backend**
```text
In seo-bot only, add an n8n workflow that runs every hour, calls my backend's GET /api/internships?status=new (read-only), and POSTs each new item to seo-bot /api/internships. Do not change backend code.
```

**Use AI to write better captions**
```text
Add an optional step in seo-bot/n8n workflow 1 between "Generate Draft" and "Download Banner": an AI node that rewrites draft.posts.instagram in a friendly, student-focused tone for Indian college freshers, under 600 characters, keeping the apply link and hashtags unchanged. If the AI node fails, fall back to the original caption.
```

**Add a new festival or banner theme**
```text
In seo-bot/data/festivals.json add <festival> on <date> with a wish message and a new colour theme key. Add the theme to THEMES in src/banner.js. Do not touch other files.
```
