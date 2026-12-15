'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { dataDir } = require('./config');

const draftsFile = path.join(dataDir, 'drafts.json');
const internshipsFile = path.join(dataDir, 'internships.json');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

// Write to a temp file then rename, so a crash never leaves half-written JSON.
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

const drafts = {
  all: () => readJson(draftsFile, []),
  get: (id) => drafts.all().find((d) => d.id === id) || null,
  findByKey: (key) => drafts.all().find((d) => d.dedupeKey === key) || null,
  add(draft) {
    const list = drafts.all();
    list.push(draft);
    writeJson(draftsFile, list);
    return draft;
  },
  update(id, patch) {
    const list = drafts.all();
    const i = list.findIndex((d) => d.id === id);
    if (i === -1) return null;
    list[i] = { ...list[i], ...patch, updatedAt: new Date().toISOString() };
    writeJson(draftsFile, list);
    return list[i];
  },
};

const internships = {
  all: () => readJson(internshipsFile, []),
  add(item) {
    const list = internships.all();
    list.push(item);
    writeJson(internshipsFile, list);
    return item;
  },
  update(id, patch) {
    const list = internships.all();
    const i = list.findIndex((x) => x.id === id);
    if (i === -1) return null;
    list[i] = { ...list[i], ...patch };
    writeJson(internshipsFile, list);
    return list[i];
  },
  nextUnposted: () => internships.all().find((x) => !x.posted) || null,
};

module.exports = { drafts, internships };
