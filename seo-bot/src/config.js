'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

// Minimal .env loader so no extra dependency is needed.
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv(path.join(ROOT, '.env'));

const port = Number(process.env.PORT || 4100);
const defaultLogo = path.join(ROOT, 'assets', 'logo.png');
const logoPath = process.env.BRAND_LOGO
  ? path.resolve(ROOT, process.env.BRAND_LOGO)
  : fs.existsSync(defaultLogo)
    ? defaultLogo
    : '';

module.exports = {
  ROOT,
  port,
  apiKey: process.env.SEO_BOT_API_KEY || '',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://localhost:${port}`).replace(/\/$/, ''),
  timezone: process.env.TIMEZONE || 'Asia/Kolkata',
  brand: {
    name: process.env.BRAND_NAME || 'Your Company Name',
    url: process.env.BRAND_URL || 'https://www.yourwebsite.com',
    applyUrl: process.env.APPLY_URL || 'https://www.yourwebsite.com/apply',
    tagline: process.env.BRAND_TAGLINE || 'Your career starts here',
    logoPath,
    matchWebsiteTheme: process.env.MATCH_WEBSITE_THEME !== 'false',
  },
  dataDir: path.join(ROOT, 'data'),
  bannersDir: path.join(ROOT, 'public', 'banners'),
};
