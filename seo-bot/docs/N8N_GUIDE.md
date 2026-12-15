# n8n Guide: take the SEO bot live

This guide goes from zero to a working flow:

```
n8n (9 AM daily) -> seo-bot makes caption + hashtags + banner
   -> Telegram message with [Approve] [Reject] buttons -> you tap
   -> approved: n8n posts to Facebook + Instagram, tells you the result
   -> rejected: nothing is posted
```

Two parts run side by side:

| Part | What it does | Where it runs |
|---|---|---|
| `seo-bot/` (this folder) | Creates captions, hashtags and banner images, remembers drafts | Your server / laptop, port 4100 |
| n8n | Schedules, talks to Telegram, posts to social media | n8n (cloud or self-hosted) |

Do the steps in order. Each step has a check so you know it worked.

---

## Step 1. Start the seo-bot

```bash
cd seo-bot
npm install
cp .env.example .env        # Windows: copy .env.example .env
```

Edit `.env`:

- `SEO_BOT_API_KEY`: any long random string (30+ characters). Save it, n8n needs it.
- `BRAND_NAME`, `BRAND_URL`, `APPLY_URL`: your company name, website, and default apply link. These are printed on every banner.
- `PUBLIC_BASE_URL`: leave as `http://localhost:4100` for now. You fix this in Step 2.

```bash
npm start
```

Check: open `http://localhost:4100/health`. You should see `{"ok":true}`.

Quick banner test (optional):

```bash
curl -X POST http://localhost:4100/api/drafts/next -H "x-api-key: YOUR_KEY"
```

This returns a draft with an `imageUrl`. Open the `/banners/dXXXX.png` part in your browser to see the banner.

---

## Step 2. Make the bot reachable from the internet

Instagram and Facebook download the banner image from a public URL. `localhost` does not work for that. Also, Telegram buttons need n8n to have a public HTTPS address (Step 4).

Pick one:

**A. Testing from your laptop (free): a tunnel**

```bash
# Cloudflare Tunnel (no account needed for quick tunnels)
cloudflared tunnel --url http://localhost:4100
```

It prints an address like `https://random-words.trycloudflare.com`. Put that in `.env` as `PUBLIC_BASE_URL`, then restart `npm start`. (ngrok works the same way: `ngrok http 4100`.)

**B. Real deployment: a small VPS or Render/Railway**

Run `npm start` (use `pm2` or Docker to keep it alive) behind HTTPS, for example `https://seo-bot.yourdomain.com`. Set `PUBLIC_BASE_URL` to that.

Check: open `PUBLIC_BASE_URL/health` from your phone on mobile data. You should see `{"ok":true}`.

Note: banner images are public by design (anyone with the exact link can view them). Everything under `/api/` needs your API key.

---

## Step 3. Create the Telegram bot and find your chat ID

1. In Telegram, open **@BotFather** and send `/newbot`. Choose a name and a username ending in `bot`.
2. BotFather replies with a **token** like `123456789:ABC...`. Keep it secret.
3. Open your new bot in Telegram and press **Start**. (A bot cannot message you until you do this.)
4. Find your **chat ID**: message **@userinfobot**, it replies with your numeric ID (for example `987654321`).

If several admins should approve, create a Telegram group, add the bot, and use the group's chat ID instead (a negative number). Note: the workflow only accepts button taps from the ID you put in `adminChatId`.

---

## Step 4. Run n8n

**Option A: n8n Cloud** (easiest). Sign up at n8n.io. It already has a public HTTPS address. Cloud cannot reach `localhost`, so the seo-bot must use a public address (Step 2) and you use that address as `botUrl` below.

**Option B: self-hosted with Docker**

```bash
docker run -d --name n8n -p 5678:5678 \
  -e WEBHOOK_URL=https://YOUR-N8N-PUBLIC-URL/ \
  -e GENERIC_TIMEZONE=Asia/Kolkata \
  -v n8n_data:/home/node/.n8n \
  docker.n8n.io/n8nio/n8n
```

`WEBHOOK_URL` must be your public HTTPS address. Telegram only sends button taps to HTTPS addresses. For testing, tunnel n8n the same way as Step 2: `cloudflared tunnel --url http://localhost:5678`, then use that address as `WEBHOOK_URL`.

If n8n runs in Docker on the same machine as the seo-bot, `localhost` inside the container is the container itself. Use `http://host.docker.internal:4100` as `botUrl` (works on Windows/Mac; on Linux add `--add-host=host.docker.internal:host-gateway` to the docker command), or just use your public seo-bot address.

Check: open n8n in the browser and create your owner account.

---

## Step 5. Add the Telegram credential in n8n

1. In n8n: **Credentials -> Create credential -> Telegram API**.
2. Paste the bot token from Step 3. Save.

---

## Step 6. Import the two workflows

1. **Workflows -> Add workflow -> menu (three dots) -> Import from file**.
2. Import `seo-bot/n8n/workflow-1-create-and-send-for-approval.json`.
3. Repeat for `seo-bot/n8n/workflow-2-approve-and-publish.json`.

In **both** workflows:

- Open the **Config** node and fill in the values:

| Field | Value |
|---|---|
| `botUrl` | `http://localhost:4100`, or your public seo-bot URL (see Step 4 notes) |
| `apiKey` | the `SEO_BOT_API_KEY` from `.env` |
| `adminChatId` | your Telegram chat ID from Step 3 |

- Click every **Telegram** node and select your Telegram credential. (Imports do not carry credentials.)

Workflow 2 also needs the social media values in its Config node: `facebookPageId`, `facebookPageToken`, `instagramUserId`. See Step 8.

Because the file was generated outside n8n, if any node shows a warning after import, open it and re-select the operation from the dropdown (for example Telegram: Send Photo). n8n versions occasionally rename a field. The logic stays the same.

---

## Step 7. Test the approval loop (before connecting social media)

1. Open workflow 2 and **Activate** it (toggle, top right). This registers the webhook with Telegram.
2. Open workflow 1 and click **Execute workflow** from the **Manual test** node.
3. Within a few seconds you should receive in Telegram: the banner image, the caption with hashtags, and two buttons.
4. Tap **Reject**. You should get "Rejected draft dXXXX. Nothing was posted."

If nothing arrives, see Troubleshooting at the bottom.

Note: the first run uses the sample internship in `data/internships.json`. Replace it with real ones (Step 9) before going live.

---

## Step 8. Connect Facebook and Instagram

The bot posts through Meta's Graph API. You need a Facebook Page and an Instagram Business or Creator account linked to that Page.

1. Go to developers.facebook.com, **Create App**, type **Business**.
2. Add the products you need. Request these permissions: `pages_manage_posts`, `pages_read_engagement`, `instagram_basic`, `instagram_content_publish`. For your own Page and account, you can use them in development mode without full app review while you are an admin of the app.
3. In **Graph API Explorer**, pick your app, generate a **User token** with those permissions, then call `GET me/accounts`. Copy your Page's `id` (that is `facebookPageId`) and its `access_token`.
4. Exchange it for a long-lived token (Meta documents this under "long-lived tokens"). A Page token derived from a long-lived user token does not expire. Put it in `facebookPageToken`.
5. Get the Instagram account ID: `GET {page-id}?fields=instagram_business_account`. The `id` inside is `instagramUserId`.
6. Paste the three values into the **Config** node in workflow 2.

For a more secure setup, move the token out of the Config node into an n8n credential (Header Auth) once everything works.

**Other platforms:** The workflow ships with Facebook and Instagram, because the API route is simple and free. For LinkedIn, add n8n's **LinkedIn** node after "Instagram: Publish" (it supports an image post using the binary banner). For X (Twitter), add the **X** node. Use `draft.posts.linkedin` and `draft.posts.x` for their text. These are already generated by the bot.

---

## Step 9. Feed it content

**Internships:** add them to the queue. The bot posts one per day, oldest first.

```bash
curl -X POST http://localhost:4100/api/internships \
  -H "x-api-key: YOUR_KEY" -H "Content-Type: application/json" \
  -d '{
    "company": "Acme Analytics",
    "role": "Data Analyst Intern",
    "location": "Nagpur",
    "stipend": "Rs 10,000 / month",
    "duration": "3 months",
    "deadline": "30 Dec 2026",
    "applyUrl": "https://yourwebsite.com/apply/acme-data-analyst"
  }'
```

Only `company` and `role` are required. You can also edit `data/internships.json` by hand. Entries with `"posted": true` are skipped.

To automate this, in n8n add a node that calls this same URL whenever a new internship is created on your website.

**Festivals:** `data/festivals.json` already has Indian festivals and national days from Dec 2026 to Oct 2027. On a festival date, that day's run posts the festival wish banner instead of an internship. Festivals marked `"approx": true` depend on the lunar calendar. Verify their dates against a calendar and edit the file. To add one, copy a line and change `id`, `name`, `date`, `wish`, `theme`.

Available themes: `default winter gold saffron tricolor yellow purple indigo green colors blue diwali`.

---

## Step 10. Go live

1. Make sure both workflows work with test taps.
2. **Activate workflow 1** (toggle top right). It now runs every day at 9:00 AM (cron `0 9 * * *`, Asia/Kolkata). Change the time inside the **Every day 9 AM** node.
3. Keep workflow 2 **active** permanently. It waits for your button taps.
4. Run the seo-bot continuously:

```bash
npm install -g pm2
pm2 start src/server.js --name seo-bot
pm2 save && pm2 startup
```

Daily life: a message arrives at 9 AM, you review the banner and text, tap **Approve & Post** or **Reject**. You get a confirmation with the platforms it reached.

Remember: approval is the safety net. Read the banner before approving. Check the company name, link and deadline.

---

## Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| Nothing arrives in Telegram | You did not press **Start** on the bot. Wrong `adminChatId`. Telegram credential not selected on the node. |
| Buttons do nothing | Workflow 2 is not **active**, or n8n has no public HTTPS `WEBHOOK_URL`. Only one workflow per bot may use a Telegram Trigger. |
| Generate Draft returns 401 | `apiKey` in Config does not match `SEO_BOT_API_KEY`. |
| Generate Draft: connection refused | seo-bot is not running, or n8n is in Docker and `botUrl` uses `localhost` (see Step 4). |
| "nothing to post" every day | No festival today and the internship queue is empty. Add internships (Step 9). |
| Instagram error "image URL could not be downloaded" | `PUBLIC_BASE_URL` is still localhost, or the tunnel stopped. Open the `imageUrl` from your phone on mobile data. |
| Facebook error about permissions or token | Token expired or is missing `pages_manage_posts`. Regenerate in Step 8. |
| Tapped twice, got "already handled" | Working as intended. Each draft can only be approved once, so double taps never double-post. |
| Wrong banner text | Edit the internship in `data/internships.json` and run workflow 1 again. Rejected drafts can be ignored. |

## Safety checklist

- Keep `.env`, your Telegram token, and the Meta token out of git (`.gitignore` already excludes `.env`).
- Only the admin ID in `adminChatId` can approve. Taps from anyone else are ignored.
- Rotate `SEO_BOT_API_KEY` if it ever leaks, then update it in both Config nodes.
- Instagram allows around 25 API posts per 24 hours per account. One post a day is far below that.
