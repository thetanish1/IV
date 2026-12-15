'use strict';

const fs = require('node:fs');
const sharp = require('sharp');

const W = 1080;
const H = 1080;
const FONT = "'IBM Plex Sans', 'DejaVu Sans', 'Liberation Sans', Arial, Helvetica, sans-serif";

// Website palette derived from frontend/tailwind.config.js & globals.css
const WEBSITE_THEME = {
  from: '#11100d',      // ink-950
  mid: '#0f244a',       // brand-950
  to: '#16386f',        // brand-900
  card: '#1a1814',      // ink-900
  border: '#26241f',    // ink-700
  brand400: '#5490e6',  // brand-400
  brand500: '#3070db',  // brand-500
  brand600: '#1d54c3',  // brand-600
  brand300: '#8ab6ef',  // brand-300
  ink200: '#ccc9c2',    // ink-200
  ink300: '#b0ada4',    // ink-300
  emerald: '#34d399',   // emerald-400
  accent: '#5490e6',
};

const THEMES = {
  default: WEBSITE_THEME,
  website: WEBSITE_THEME,
  winter: { ...WEBSITE_THEME, glow: '#10b981' },
  gold: { ...WEBSITE_THEME, glow: '#f59e0b' },
  saffron: { ...WEBSITE_THEME, glow: '#f97316' },
  tricolor: { ...WEBSITE_THEME, glow: '#22c55e' },
  yellow: { ...WEBSITE_THEME, glow: '#eab308' },
  purple: { ...WEBSITE_THEME, glow: '#a855f7' },
  indigo: { ...WEBSITE_THEME, glow: '#6366f1' },
  green: { ...WEBSITE_THEME, glow: '#10b981' },
  colors: { ...WEBSITE_THEME, glow: '#ec4899' },
  blue: { ...WEBSITE_THEME, glow: '#3070db' },
  diwali: { ...WEBSITE_THEME, glow: '#f59e0b' },
};

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Greedy word wrap by character count. Splits overlong words and truncates with an ellipsis past maxLines.
function wrap(text, maxChars, maxLines) {
  const rawWords = String(text ?? '').split(/\s+/).filter(Boolean);
  const words = [];
  for (const w of rawWords) {
    if (w.length <= maxChars) {
      words.push(w);
    } else {
      for (let i = 0; i < w.length; i += maxChars) {
        words.push(w.slice(i, i + maxChars));
      }
    }
  }
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length <= maxChars) {
      cur = (cur + ' ' + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/.{0,2}$/, '') + '…';
    return kept;
  }
  return lines;
}

const shortUrl = (u) => String(u || '').replace(/^https?:\/\//i, '').replace(/\/$/, '');

// Shrink font so a single line fits in `width` px (rough 0.58em avg char width).
function fitFont(text, width, max, min = 20) {
  const size = Math.floor(width / (Math.max(text.length, 1) * 0.58));
  return Math.max(min, Math.min(max, size));
}

function textLines(lines, x, y, size, lineHeight, attrs) {
  return lines
    .map((l, i) => `<text x="${x}" y="${y + i * lineHeight}" font-size="${size}" ${attrs}>${esc(l)}</text>`)
    .join('');
}

function defs(theme) {
  const glowColor = theme.glow || theme.brand500;
  return `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${theme.from}"/>
      <stop offset="0.55" stop-color="${theme.mid}"/>
      <stop offset="1" stop-color="${theme.to}"/>
    </linearGradient>
    <linearGradient id="ctaGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${theme.brand600}"/>
      <stop offset="1" stop-color="${theme.brand500}"/>
    </linearGradient>
    <linearGradient id="accentBar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${theme.brand400}"/>
      <stop offset="1" stop-color="${theme.brand300}"/>
    </linearGradient>
    <radialGradient id="topGlow" cx="0.82" cy="0.14" r="0.45">
      <stop offset="0" stop-color="${theme.brand500}" stop-opacity="0.28"/>
      <stop offset="1" stop-color="${theme.brand500}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="bottomGlow" cx="0.15" cy="0.85" r="0.45">
      <stop offset="0" stop-color="${glowColor}" stop-opacity="0.16"/>
      <stop offset="1" stop-color="${glowColor}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#topGlow)"/>
  <rect width="${W}" height="${H}" fill="url(#bottomGlow)"/>
  <circle cx="960" cy="140" r="240" fill="${theme.brand400}" fill-opacity="0.06"/>
  <circle cx="80" cy="960" r="280" fill="${theme.brand500}" fill-opacity="0.06"/>`;
}

// Website Navbar-inspired header with space reserved for the 64x64 company logo on the left.
function brandHeader(brand, theme, hasLogo) {
  const nameX = hasLogo ? 142 : 60;
  const maxWidth = hasLogo ? 560 : 640;
  const nameSize = fitFont(brand.name, maxWidth, 38, 24);
  const isIVT = brand.name.trim().toLowerCase() === 'internvision tech';

  const wordmark = isIVT
    ? `<text x="${nameX}" y="102" font-size="${nameSize}" font-weight="bold" fill="#ffffff" font-family="${FONT}">InternVision <tspan fill="${theme.brand400}">Tech</tspan></text>`
    : `<text x="${nameX}" y="102" font-size="${nameSize}" font-weight="bold" fill="#ffffff" font-family="${FONT}">${esc(brand.name)}</text>`;

  return `
  <rect x="0" y="0" width="${W}" height="146" fill="#11100d" fill-opacity="0.72"/>
  ${wordmark}
  <rect x="748" y="64" width="272" height="46" rx="23" fill="#1a1814" stroke="${theme.brand500}" stroke-opacity="0.55" stroke-width="1.5"/>
  <text x="884" y="94" font-size="18" font-weight="bold" fill="${theme.brand300}" text-anchor="middle" font-family="${FONT}" letter-spacing="1.2">VIRTUAL TECH PORTAL</text>
  <line x1="60" y1="146" x2="1020" y2="146" stroke="${theme.border}" stroke-width="2"/>`;
}

function internshipSvg(d, brand, hasLogo) {
  const theme = WEBSITE_THEME;
  const company = d.company || brand.name;
  const applyUrl = d.applyUrl || brand.applyUrl;

  const roleLines = wrap(d.role, 20, 2);
  const roleY = 355;
  const roleEnd = roleY + (roleLines.length - 1) * 82;

  const companyLines = wrap(company, 28, 2);
  const companyY = roleEnd + 74;
  const companyEnd = companyY + (companyLines.length - 1) * 56;

  const details = [
    d.location && ['Location', d.location],
    d.stipend && ['Stipend', d.stipend],
    d.duration && ['Duration', d.duration],
    d.deadline && ['Apply by', d.deadline],
  ].filter(Boolean);
  const detailsY = companyEnd + 58;
  const detailSvg = details
    .map(([k, v], i) => {
      const label = `${k}: ${v}`;
      const size = fitFont(label, 960, 32, 20);
      const val = String(v).length > 52 ? String(v).slice(0, 50) + '…' : String(v);
      return `<text x="60" y="${detailsY + i * 44}" font-size="${size}" fill="${theme.ink300}" font-family="${FONT}">${esc(k)}: <tspan fill="#ffffff" font-weight="bold">${esc(val)}</tspan></text>`;
    })
    .join('');

  const cta = `APPLY NOW: ${shortUrl(applyUrl)}`;
  const ctaSize = fitFont(cta, 900, 34, 20);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${defs(theme)}
  ${brandHeader(brand, theme, hasLogo)}

  <rect x="60" y="198" width="440" height="58" rx="10" fill="${theme.brand500}"/>
  <text x="280" y="236" font-size="25" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="${FONT}" letter-spacing="1.2">INTERNSHIP OPPORTUNITY</text>

  ${textLines(roleLines, 60, roleY, 74, 82, `font-weight="bold" fill="#ffffff" font-family="${FONT}"`)}
  ${textLines(companyLines, 60, companyY, 44, 56, `font-weight="bold" fill="${theme.brand400}" font-family="${FONT}"`)}
  ${detailSvg}

  <rect x="60" y="834" width="960" height="98" rx="14" fill="url(#ctaGrad)" stroke="${theme.brand300}" stroke-opacity="0.45" stroke-width="2"/>
  <text x="540" y="${883 + Math.round(ctaSize / 3)}" font-size="${ctaSize}" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="${FONT}">${esc(cta)}</text>

  <text x="60" y="1005" font-size="${fitFont(shortUrl(brand.url), 440, 28, 18)}" fill="${theme.ink200}" font-family="${FONT}">${esc(shortUrl(brand.url))}</text>
  <text x="1020" y="1005" font-size="26" font-weight="bold" fill="${theme.emerald}" text-anchor="end" font-family="${FONT}">Best wishes for your career!</text>
</svg>`;
}

function festivalSvg(d, brand, hasLogo) {
  const theme = brand.matchWebsiteTheme !== false ? WEBSITE_THEME : (THEMES[d.theme] || WEBSITE_THEME);
  const headline = d.headline || `Happy ${d.name}!`;
  const headLines = wrap(headline, 14, 3);
  const headSize = headLines.length > 2 ? 96 : 114;
  const headY = 295;
  const headEnd = headY + (headLines.length - 1) * (headSize + 14);

  const wishLines = wrap(d.wish, 38, 4);
  const wishY = headEnd + 104;

  const applyShort = shortUrl(brand.applyUrl);
  const applyText = `Apply Now: ${applyShort}`;
  const applySize = fitFont(applyText, 840, 28, 18);

  const isIVT = brand.name.trim().toLowerCase() === 'internvision tech';
  const cardBrandText = isIVT
    ? `<text x="${hasLogo ? 168 : 84}" y="896" font-size="${fitFont(brand.name, 780, 46, 26)}" font-weight="bold" fill="#ffffff" font-family="${FONT}">InternVision <tspan fill="${theme.brand400}">Tech</tspan></text>`
    : `<text x="${hasLogo ? 168 : 84}" y="896" font-size="${fitFont(brand.name, 780, 46, 26)}" font-weight="bold" fill="#ffffff" font-family="${FONT}">${esc(brand.name)}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${defs(theme)}
  ${brandHeader(brand, theme, hasLogo)}

  ${textLines(headLines, 60, headY, headSize, headSize + 14, `font-weight="bold" fill="#ffffff" font-family="${FONT}"`)}
  <rect x="60" y="${headEnd + 44}" width="180" height="8" rx="4" fill="url(#accentBar)"/>
  ${textLines(wishLines, 60, wishY, 34, 52, `fill="${theme.ink200}" font-family="${FONT}"`)}

  <!-- Website-styled glass card -->
  <rect x="52" y="772" width="976" height="252" rx="20" fill="#11100d" fill-opacity="0.92" stroke="${theme.brand500}" stroke-opacity="0.55" stroke-width="2"/>
  <text x="${hasLogo ? 168 : 84}" y="832" font-size="22" font-weight="bold" fill="${theme.brand400}" font-family="${FONT}" letter-spacing="1">INTERNSHIPS &amp; PRODUCTION TECH CAREERS</text>
  ${cardBrandText}
  <text x="${hasLogo ? 168 : 84}" y="944" font-size="${fitFont(shortUrl(brand.url), 780, 28, 18)}" fill="${theme.ink300}" font-family="${FONT}">${esc(shortUrl(brand.url))}</text>
  <rect x="84" y="962" width="912" height="44" rx="10" fill="url(#ctaGrad)"/>
  <text x="540" y="992" font-size="${applySize}" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="${FONT}">${esc(applyText)}</text>
</svg>`;
}

async function renderBanner(type, data, brand) {
  const hasLogo = Boolean(brand && brand.logoPath && fs.existsSync(brand.logoPath));
  const svg =
    type === 'festival'
      ? festivalSvg(data, brand, hasLogo)
      : internshipSvg(data, brand, hasLogo);

  let pipeline = sharp(Buffer.from(svg));

  if (hasLogo) {
    const headerLogo = await sharp(brand.logoPath)
      .resize(64, 64, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();

    const composites = [{ input: headerLogo, left: 60, top: 56 }];

    if (type === 'festival') {
      const cardLogo = await sharp(brand.logoPath)
        .resize(68, 68, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      composites.push({ input: cardLogo, left: 80, top: 822 });
    }

    pipeline = pipeline.composite(composites);
  }

  return pipeline.png({ compressionLevel: 9 }).toBuffer();
}

module.exports = { renderBanner };
