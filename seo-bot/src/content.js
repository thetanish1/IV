'use strict';

// Builds captions + hashtags per platform. Pure functions, no I/O.

const BASE_TAGS = ['#Internship', '#InternshipAlert', '#Careers', '#Hiring', '#FreshersJobs', '#StudentOpportunity'];
const FESTIVAL_TAGS = ['#Festival', '#Wishes', '#Greetings'];

function toTag(text) {
  const cleaned = String(text || '')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');
  return cleaned ? `#${cleaned}` : '';
}

function uniq(list) {
  const seen = new Set();
  return list.filter((t) => {
    const k = t.toLowerCase();
    if (!t || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function stripProtocol(url) {
  return String(url || '').replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

function fitX(text, tags, max = 270) {
  let out = text;
  for (const t of tags) {
    if ((out + ' ' + t).length <= max) out += ' ' + t;
  }
  return out.length > max ? out.slice(0, max - 1) + '…' : out;
}

function internshipContent(i, brand) {
  const company = i.company;
  const role = i.role;
  const applyUrl = i.applyUrl || brand.applyUrl;
  const details = [
    i.location && `📍 Location: ${i.location}`,
    i.stipend && `💰 Stipend: ${i.stipend}`,
    i.duration && `⏳ Duration: ${i.duration}`,
    i.deadline && `🗓️ Apply by: ${i.deadline}`,
  ].filter(Boolean);

  const tags = uniq([
    ...BASE_TAGS,
    toTag(role),
    toTag(company),
    toTag(i.location),
    toTag(brand.name),
    '#CareerGrowth',
    '#ApplyNow',
  ]).slice(0, 14);

  const body = [
    `🚀 Internship Opportunity: ${role} at ${company}`,
    '',
    ...details,
    '',
    `👉 Apply here: ${applyUrl}`,
    `🌐 More openings: ${brand.url}`,
    '',
    `Wishing you the very best! — ${brand.name}`,
  ].join('\n');

  const xText = `🚀 ${role} internship at ${company}${i.location ? ' (' + i.location + ')' : ''}. Apply: ${applyUrl}`;

  return {
    title: `Internship: ${role} at ${company}`,
    hashtags: tags,
    posts: {
      instagram: `${body}\n\n${tags.join(' ')}`,
      facebook: `${body}\n\n${tags.join(' ')}`,
      linkedin: `${body}\n\n${tags.slice(0, 8).join(' ')}`,
      x: fitX(xText, tags),
    },
  };
}

function festivalContent(f, brand) {
  const headline = f.headline || `Happy ${f.name}!`;
  const applyUrl = brand.applyUrl;

  const tags = uniq([
    toTag(`Happy ${f.name}`),
    toTag(f.name),
    ...FESTIVAL_TAGS,
    toTag(brand.name),
    '#Internship',
    '#Careers',
    '#India',
  ]).slice(0, 12);

  const body = [
    `🎉 ${headline}`,
    '',
    f.wish,
    '',
    `Looking for your first break? Explore internships and apply: ${applyUrl}`,
    `🌐 ${brand.url}`,
    '',
    `— Team ${brand.name}`,
  ].join('\n');

  const xText = `🎉 ${headline} ${f.wish} Explore internships: ${applyUrl}`;

  return {
    title: `Festival: ${f.name}`,
    hashtags: tags,
    posts: {
      instagram: `${body}\n\n${tags.join(' ')}`,
      facebook: `${body}\n\n${tags.join(' ')}`,
      linkedin: `${body}\n\n${tags.slice(0, 8).join(' ')}`,
      x: fitX(xText, tags),
    },
  };
}

module.exports = { internshipContent, festivalContent, stripProtocol };
