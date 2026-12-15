'use strict';

// Smoke test: starts the server on a temp port with an isolated data dir copy and exercises the API.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PORT = 4199;
const KEY = 'test-key-1234567890-abcdef';
const base = `http://localhost:${PORT}`;
const h = { 'x-api-key': KEY, 'content-type': 'application/json' };

// Isolated copy so the test never alters real data/ files.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-bot-test-'));
fs.cpSync(ROOT, tmp, { recursive: true, filter: (s) => !s.includes('node_modules') && !s.endsWith('.env') });
for (const f of ['drafts.json']) fs.rmSync(path.join(tmp, 'data', f), { force: true });

const nodePath = [path.join(ROOT, 'node_modules'), process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
const child = spawn('node', ['src/server.js'], {
  cwd: tmp,
  env: { ...process.env, NODE_PATH: nodePath, PORT: String(PORT), SEO_BOT_API_KEY: KEY, PUBLIC_BASE_URL: base, BRAND_NAME: 'Acme Careers', BRAND_URL: 'https://acme.example', APPLY_URL: 'https://acme.example/apply' },
  stdio: 'inherit',
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`);
  if (!ok) failed++;
};
const call = async (method, p, body, headers = h) => {
  const r = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, body: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
};

(async () => {
  for (let i = 0; i < 30; i++) {
    try { if ((await fetch(base + '/health')).ok) break; } catch {}
    await sleep(200);
  }

  check('health', (await call('GET', '/health')).status === 200);
  check('auth required', (await call('GET', '/api/drafts', null, {})).status === 401);

  // internship draft + banner
  let r = await call('POST', '/api/drafts/internship', {
    company: 'Sample Analytics Pvt Ltd', role: 'Data Analyst Intern', location: 'Nagpur',
    stipend: 'Rs 10,000 / month', duration: '3 months', deadline: '30 Dec 2026',
    applyUrl: 'https://acme.example/apply/data-analyst',
  });
  check('create internship draft', r.status === 201 && r.body.draft.status === 'pending');
  const d1 = r.body.draft;
  check('x caption <= 280', d1.posts.x.length <= 280, `(${d1.posts.x.length})`);
  check('hashtags present', d1.hashtags.length > 5);
  const img = await call('GET', `/banners/${d1.imageFile}`, null, {});
  check('banner is png', img.status === 200 && img.body.subarray(1, 4).toString() === 'PNG');
  fs.writeFileSync(path.join(os.tmpdir(), 'banner-internship.png'), img.body);

  // festival draft
  r = await call('POST', '/api/drafts/festival', { name: 'Diwali', theme: 'diwali', wish: 'May the festival of lights fill your life with happiness, prosperity and great opportunities.' });
  check('create festival draft', r.status === 201);
  const f = await call('GET', `/banners/${r.body.draft.imageFile}`, null, {});
  fs.writeFileSync(path.join(os.tmpdir(), 'banner-festival.png'), f.body);

  // validation
  check('missing fields -> 400', (await call('POST', '/api/drafts/internship', { role: 'x' })).status === 400);
  check('invalid leadDays -> 400', (await call('POST', '/api/drafts/next', { leadDays: 'bad' })).status === 400);
  check('xml chars escaped', (await call('POST', '/api/drafts/internship', { company: 'A & B <Ltd>', role: 'Dev "Intern"' })).status === 201);

  // festivals & internship queue endpoints
  const fList = await call('GET', '/api/festivals');
  check('festivals list', fList.status === 200 && Array.isArray(fList.body) && fList.body.length > 0);
  const fUp = await call('GET', '/api/festivals/upcoming?days=30');
  check('upcoming festivals', fUp.status === 200 && Array.isArray(fUp.body));
  const iAdd = await call('POST', '/api/internships', {
    company: 'InternVision Tech', role: 'Full Stack Web Development Intern',
    location: 'Remote / India', stipend: 'Performance-Based', duration: '2 Months', deadline: '31 Dec 2026',
    applyUrl: 'https://www.internvisiontech.me/apply',
  });
  check('add internship to queue', iAdd.status === 201 && iAdd.body.posted === false);

  // body size limit -> 413
  const hugeRes = await fetch(base + '/api/internships', {
    method: 'POST',
    headers: h,
    body: JSON.stringify({ company: 'X', role: 'Y', pad: 'a'.repeat(1024 * 1024 + 100) }),
  });
  check('body limit -> 413', hugeRes.status === 413);

  // status machine
  check('approve', (await call('POST', `/api/drafts/${d1.id}/status`, { status: 'approved' })).status === 200);
  check('publish', (await call('POST', `/api/drafts/${d1.id}/status`, { status: 'published', results: { facebook: 'ok' } })).status === 200);
  check('cannot reject published', (await call('POST', `/api/drafts/${d1.id}/status`, { status: 'rejected' })).status === 409);
  check('unknown draft -> 404', (await call('GET', '/api/drafts/dnope')).status === 404);

  // next: queue pick (sample + added internship) then empty
  r = await call('POST', '/api/drafts/next', {});
  check('next picks queued internship 1', r.status === 200 && r.body.draft && r.body.draft.type === 'internship', `(${r.body.reason})`);
  r = await call('POST', '/api/drafts/next', {});
  check('next picks queued internship 2', r.status === 200 && r.body.draft && r.body.draft.type === 'internship', `(${r.body.reason})`);
  r = await call('POST', '/api/drafts/next', {});
  check('next with empty queue returns null draft', r.status === 200 && r.body.draft === null);

  // path traversal
  check('traversal blocked', (await call('GET', '/banners/..%2f..%2f.env', null, {})).status === 404);

  child.kill();
  await sleep(200);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  console.log('Banners written to', os.tmpdir());
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); child.kill(); process.exit(1); });
