'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');
const { drafts, internships } = require('./store');
const service = require('./service');
const { upcoming, loadFestivals } = require('./festivals');

if (!config.apiKey || config.apiKey.length < 16) {
  console.error('SEO_BOT_API_KEY is missing or too short (min 16 chars). Set it in seo-bot/.env');
  process.exit(1);
}

function send(res, status, body, headers = {}) {
  const isBuffer = Buffer.isBuffer(body);
  const payload = isBuffer ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': isBuffer ? 'image/png' : 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    ...headers,
  });
  res.end(payload);
}

function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let settled = false;
    const chunks = [];
    req.on('data', (c) => {
      if (settled) return;
      size += c.length;
      if (size > limit) {
        settled = true;
        chunks.length = 0;
        req.pause();
        reject(Object.assign(new Error('Body too large'), { status: 413 }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Body must be valid JSON'), { status: 400 }));
      }
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function authorized(req) {
  const given = String(req.headers['x-api-key'] || '');
  const a = Buffer.from(given);
  const b = Buffer.from(config.apiKey);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    const m = req.method;

    if (m === 'GET' && p === '/health') return send(res, 200, { ok: true });

    // Banner images are public on purpose: Instagram/Facebook must be able to download them.
    if (m === 'GET' && p.startsWith('/banners/')) {
      const name = path.basename(p);
      if (!/^[A-Za-z0-9_-]+\.png$/.test(name)) return send(res, 404, { error: 'Not found' });
      const file = path.join(config.bannersDir, name);
      if (!fs.existsSync(file)) return send(res, 404, { error: 'Not found' });
      return send(res, 200, fs.readFileSync(file), { 'Cache-Control': 'public, max-age=3600' });
    }

    if (!p.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
    if (!authorized(req)) return send(res, 401, { error: 'Unauthorized' });

    // --- Festivals ---
    if (m === 'GET' && p === '/api/festivals') return send(res, 200, loadFestivals());
    if (m === 'GET' && p === '/api/festivals/upcoming') {
      const rawDays = Number(url.searchParams.get('days') || 0);
      const days = Number.isFinite(rawDays) ? Math.min(Math.max(rawDays, 0), 60) : 0;
      return send(res, 200, upcoming(days));
    }

    // --- Internship queue ---
    if (m === 'GET' && p === '/api/internships') return send(res, 200, internships.all());
    if (m === 'POST' && p === '/api/internships') {
      return send(res, 201, service.addInternship(await readBody(req)));
    }

    // --- Drafts ---
    if (m === 'POST' && p === '/api/drafts/next') {
      const body = await readBody(req);
      const rawLead = body.leadDays === undefined ? 0 : Number(body.leadDays);
      if (!Number.isFinite(rawLead) || rawLead < 0 || rawLead > 60) {
        return send(res, 400, { error: 'leadDays must be a number between 0 and 60' });
      }
      return send(res, 200, await service.createNextDraft({ leadDays: Math.floor(rawLead) }));
    }
    if (m === 'POST' && p === '/api/drafts/internship') {
      return send(res, 201, { draft: await service.createInternshipDraft(await readBody(req)) });
    }
    if (m === 'POST' && p === '/api/drafts/festival') {
      return send(res, 201, { draft: await service.createFestivalDraft(await readBody(req)) });
    }
    if (m === 'GET' && p === '/api/drafts') {
      const status = url.searchParams.get('status');
      const list = drafts.all().filter((d) => !status || d.status === status);
      return send(res, 200, list);
    }

    const one = p.match(/^\/api\/drafts\/([A-Za-z0-9_-]+)$/);
    if (m === 'GET' && one) {
      const d = drafts.get(one[1]);
      return d ? send(res, 200, d) : send(res, 404, { error: 'Draft not found' });
    }

    const st = p.match(/^\/api\/drafts\/([A-Za-z0-9_-]+)\/status$/);
    if (m === 'POST' && st) {
      const { status, results } = await readBody(req);
      const updated = service.setStatus(st[1], status, results ? { results } : {});
      return send(res, 200, updated);
    }

    return send(res, 404, { error: 'Not found' });
  } catch (err) {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    send(res, status, { error: err.message || 'Internal error' }, status === 413 ? { Connection: 'close' } : {});
  }
});

server.listen(config.port, () => {
  console.log(`seo-bot listening on :${config.port}`);
  console.log(`Public base URL: ${config.publicBaseUrl}`);
});

module.exports = server;
