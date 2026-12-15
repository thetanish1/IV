'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { drafts, internships } = require('./store');
const { internshipContent, festivalContent } = require('./content');
const { renderBanner } = require('./banner');
const { upcoming } = require('./festivals');

const STATUSES = ['pending', 'approved', 'rejected', 'published', 'failed'];
// Allowed moves. Prevents double-clicks on Telegram buttons from re-posting.
const TRANSITIONS = {
  pending: ['approved', 'rejected'],
  approved: ['published', 'failed', 'rejected'],
  failed: ['approved', 'published'],
  rejected: [],
  published: [],
};

const newId = () => 'd' + crypto.randomBytes(4).toString('hex');

async function buildDraft({ type, data, dedupeKey }) {
  const id = newId();
  const content =
    type === 'festival' ? festivalContent(data, config.brand) : internshipContent(data, config.brand);

  const png = await renderBanner(type, data, config.brand);
  fs.mkdirSync(config.bannersDir, { recursive: true });
  const imageFile = `${id}.png`;
  fs.writeFileSync(path.join(config.bannersDir, imageFile), png);

  const draft = {
    id,
    type,
    status: 'pending',
    title: content.title,
    posts: content.posts,
    hashtags: content.hashtags,
    imageFile,
    imageUrl: `${config.publicBaseUrl}/banners/${imageFile}`,
    source: data,
    dedupeKey: dedupeKey || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  return drafts.add(draft);
}

function requireFields(obj, fields) {
  const missing = fields.filter((f) => !obj[f] || !String(obj[f]).trim());
  if (missing.length) {
    const err = new Error(`Missing required field(s): ${missing.join(', ')}`);
    err.status = 400;
    throw err;
  }
}

async function createInternshipDraft(input) {
  requireFields(input, ['company', 'role']);
  return buildDraft({ type: 'internship', data: input });
}

async function createFestivalDraft(input) {
  requireFields(input, ['name', 'wish']);
  return buildDraft({ type: 'festival', data: input });
}

// What the daily n8n run calls: festival of the day first, otherwise the next queued internship.
async function createNextDraft({ leadDays = 0 } = {}) {
  for (const f of upcoming(leadDays)) {
    const key = `festival:${f.id}`;
    if (!drafts.findByKey(key)) {
      return {
        reason: `festival: ${f.name}`,
        draft: await buildDraft({ type: 'festival', data: f, dedupeKey: key }),
      };
    }
  }

  const item = internships.nextUnposted();
  if (item) {
    const draft = await buildDraft({
      type: 'internship',
      data: item,
      dedupeKey: `internship:${item.id}`,
    });
    internships.update(item.id, { posted: true, draftId: draft.id });
    return { reason: `internship: ${item.role} at ${item.company}`, draft };
  }

  return { reason: 'nothing to post: no festival today and no queued internships', draft: null };
}

function setStatus(id, status, extra = {}) {
  if (!STATUSES.includes(status)) {
    const err = new Error(`Invalid status. Use one of: ${STATUSES.join(', ')}`);
    err.status = 400;
    throw err;
  }
  const current = drafts.get(id);
  if (!current) {
    const err = new Error('Draft not found');
    err.status = 404;
    throw err;
  }
  if (current.status !== status && !TRANSITIONS[current.status].includes(status)) {
    const err = new Error(`Cannot move draft from ${current.status} to ${status}`);
    err.status = 409;
    throw err;
  }
  const patch = { status, ...extra };
  if (status === 'approved') patch.approvedAt = new Date().toISOString();
  if (status === 'published') patch.publishedAt = new Date().toISOString();
  return drafts.update(id, patch);
}

function addInternship(input) {
  requireFields(input, ['company', 'role']);
  const item = {
    id: 'int-' + crypto.randomBytes(4).toString('hex'),
    company: String(input.company).trim(),
    role: String(input.role).trim(),
    location: input.location || '',
    stipend: input.stipend || '',
    duration: input.duration || '',
    deadline: input.deadline || '',
    applyUrl: input.applyUrl || '',
    posted: false,
  };
  return internships.add(item);
}

module.exports = {
  createInternshipDraft,
  createFestivalDraft,
  createNextDraft,
  setStatus,
  addInternship,
};
