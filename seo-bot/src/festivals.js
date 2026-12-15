'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { dataDir, timezone } = require('./config');

function loadFestivals() {
  return JSON.parse(fs.readFileSync(path.join(dataDir, 'festivals.json'), 'utf8'));
}

// "YYYY-MM-DD" for today in the configured timezone.
function todayString(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Festivals that fall between today and today + leadDays (inclusive).
function upcoming(leadDays = 0, now = new Date()) {
  const start = todayString(now);
  const end = addDays(start, leadDays);
  return loadFestivals().filter((f) => f.date >= start && f.date <= end);
}

module.exports = { loadFestivals, upcoming, todayString, addDays };
