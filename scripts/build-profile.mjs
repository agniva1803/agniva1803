#!/usr/bin/env node
// Builds every panel of the profile README as plain SVG, from real data.
//   hero       identity + "activity orbit": one ring per year, one tick per active day
//   activity   the analytics dashboard
//   project-*  one row per project, with its live status
//   stack      tools
// Each panel has a wide version and a phone version (-m).
// No dependencies, Node 20+. Data: GitHub API (GH_TOKEN) and HTTP checks of the live sites.
//   node scripts/build-profile.mjs [--out assets] [--data data/status-history.json]
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = opt('out', 'assets');
const DATA = opt('data', 'data/status-history.json');
const USER = process.env.PROFILE_USER || 'agniva1803';
const TOKEN = process.env.GH_TOKEN || '';

const PAGE = `https://${USER}.github.io/${USER}/`; // the interactive version, served by GitHub Pages from /docs

const PROJECTS = [
  { id: 'gigflow', name: 'GigFlow', desc: 'Full-stack CRM: lead pipeline, role-based access, follow-ups and analytics', stack: 'React · TypeScript · Node.js · MongoDB',
    sites: [{ key: 'GigFlow app', url: 'https://gig-flow-nu-one.vercel.app/' }, { key: 'GigFlow API', label: 'API', url: 'https://gigflow-kn78.onrender.com/health' }] },
  { id: 'spendwise', name: 'SpendWise AI', desc: 'AI spend auditor for startups: finds overspend across 8 tools', stack: 'Next.js · TypeScript · Anthropic',
    sites: [{ key: 'SpendWise AI', url: 'https://audit-eta-sepia.vercel.app/' }] },
  { id: 'taskmanager', name: 'FastAPI Task Manager', desc: 'Task manager with JWT auth and SQLite persistence', stack: 'Python · FastAPI · SQLite',
    sites: [{ key: 'Task Manager', url: 'https://fastapi-task-manager-znn3.onrender.com/' }] },
  { id: 'penguinx', name: 'PenguinX-AI', desc: 'AI-powered TypeScript platform in the Penguin ecosystem', stack: 'TypeScript · AI',
    sites: [{ key: 'PenguinX-AI', url: 'https://penguin-x-ai.vercel.app/' }] },
  { id: 'penguinos', name: 'PenguinOS', desc: 'Custom Android OS built on AOSPA, contributor 2023–2025', stack: 'Java · Android · AOSP', sites: [] },
];
const STACK = [
  ['Languages', ['Python', 'TypeScript', 'JavaScript', 'C++', 'Java', 'Kotlin', 'SQL', 'Rust']],
  ['Frontend', ['React', 'Next.js', 'Tailwind CSS']],
  ['Backend and data', ['Node.js', 'Express', 'FastAPI', 'MongoDB', 'PostgreSQL', 'TensorFlow']],
  ['Cloud and platform', ['AWS', 'Docker', 'GitHub Actions', 'Vercel', 'Android / AOSP']],
];

// ---------------------------------------------------------------- drawing kit
const C = { bg: '#0b0f16', line: '#222b38', grid: '#1a212c', text: '#eef2f7', mid: '#a9b4c2', dim: '#7f8b9a', accent: '#ff7a45', ok: '#3fb950', bad: '#f85149' };
const RAMP = ['#18202b', '#5c2f1f', '#96452a', '#d65f36', '#ff8f5e']; // one hue, dark to light
const SANS = `-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`;
const MONO = `ui-monospace, 'SF Mono', Consolas, 'Roboto Mono', 'Liberation Mono', monospace`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r1 = (x) => Math.round(x * 10) / 10;
const fmt = (n) => Number(n).toLocaleString('en-US');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const utc = (d) => new Date(d + 'T00:00:00Z');
const day = (d) => { const x = utc(d); return `${x.getUTCDate()} ${MON[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
const stamp = (d) => `${d.getUTCDate()} ${MON[d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
const T = (x, y, s, { size = 13, fill = C.mid, w = 400, a = 'start', mono = false, ls = 0, cls = '' } = {}) =>
  `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" fill="${fill}" font-weight="${w}" text-anchor="${a}"${mono ? ' class="m"' : cls ? ` class="${cls}"` : ''}${ls ? ` letter-spacing="${ls}"` : ''}>${esc(s)}</text>`;
const R = (x, y, w, h, fill, rx = 0, extra = '') => `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(Math.max(0, w))}" height="${r1(Math.max(0, h))}" rx="${rx}" fill="${fill}" ${extra}/>`;
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
function wrap(s, n) { const out = ['']; for (const w of s.split(' ')) { const l = out[out.length - 1]; if ((l + ' ' + w).trim().length > n) out.push(w); else out[out.length - 1] = (l + ' ' + w).trim(); } return out; }
const CSS = `text{font-family:${SANS}}.m{font-family:${MONO}}
.up{transform-box:fill-box;transform-origin:50% 100%;animation:up .9s cubic-bezier(.2,.8,.2,1) both}@keyframes up{from{transform:scaleY(0)}}
.rt{transform-box:fill-box;transform-origin:0 50%;animation:rt .9s cubic-bezier(.2,.8,.2,1) both}@keyframes rt{from{transform:scaleX(0)}}
.in{animation:in .8s ease both}@keyframes in{from{opacity:0}}
.ping{transform-box:fill-box;transform-origin:center;animation:ping 2.6s ease-out infinite}@keyframes ping{from{transform:scale(1);opacity:.7}to{transform:scale(2.8);opacity:0}}
@keyframes edge{to{transform:translateX(calc(var(--w) + 220px))}}.edge{animation:edge 6s linear infinite}
.beat{animation:beat 3.2s ease-in-out infinite}@keyframes beat{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){.up,.rt,.sweep,.edge,.drift,.mote{animation:none!important}.edge,.mote{display:none}.ping{animation:beat 2.6s ease-in-out infinite}}`;
const svg = (w, h, label, body, { css = '', defs = '' } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<style>${CSS}${css}</style><defs>${defs}<clipPath id="clip"><rect width="${w}" height="${h}" rx="12"/></clipPath></defs>
<g clip-path="url(#clip)"><rect width="${w}" height="${h}" fill="${C.bg}"/>${body}</g>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="12" fill="none" stroke="${C.line}"/></svg>`;

// Discrete highlight: item i of n is on for `step` seconds, then the next one, forever.
const turn = (i, n, step, attr = 'opacity', on = 1, off = 0) => n < 2 ? '' : `<animate attributeName="${attr}" calcMode="discrete" dur="${r1(n * step)}s" repeatCount="indefinite" ` +
  (i === 0 ? `values="${on};${off}" keyTimes="0;${(1 / n).toFixed(4)}"/>` : i === n - 1 ? `values="${off};${on}" keyTimes="0;${(i / n).toFixed(4)}"/>` : `values="${off};${on};${off}" keyTimes="0;${(i / n).toFixed(4)};${((i + 1) / n).toFixed(4)}"/>`);
const live = (x, y) => `<circle class="ping" cx="${x}" cy="${y}" r="3.5" fill="${C.ok}"/><circle cx="${x}" cy="${y}" r="3.5" fill="${C.ok}"/>`;
const EDGE = `<linearGradient id="edge"><stop offset="0" stop-color="${C.accent}" stop-opacity="0"/><stop offset=".5" stop-color="${C.accent}"/><stop offset="1" stop-color="${C.accent}" stop-opacity="0"/></linearGradient>`;
const edge = (w, delay = 0) => `<rect class="edge" style="animation-delay:-${delay}s;--w:${w}px" x="-220" y="0" width="220" height="2" fill="url(#edge)"/>`;

// ---------------------------------------------------------------- GitHub data
async function gql(query) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-widgets' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`GitHub GraphQL HTTP ${res.status}`);
  const body = await res.json();
  if (body.errors) throw new Error(`GitHub GraphQL: ${body.errors.map((e) => e.message).join('; ')}`);
  return body.data;
}

async function fetchGitHub() {
  const first = await gql(`{ user(login: "${USER}") { createdAt } }`);
  const y0 = new Date(first.user.createdAt).getUTCFullYear(), y1 = new Date().getUTCFullYear();
  const now = new Date().toISOString().slice(0, 19) + 'Z';
  let q = '';
  for (let y = y0; y <= y1; y++) q += `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y === y1 ? now : `${y}-12-31T23:59:59Z`}") {
    totalCommitContributions totalPullRequestContributions totalIssueContributions totalPullRequestReviewContributions totalRepositoryContributions
    commitContributionsByRepository(maxRepositories: 25) { repository { name isPrivate } contributions { totalCount } }
    contributionCalendar { weeks { contributionDays { date contributionCount } } } }\n`;
  const { user: u } = await gql(`{ user(login: "${USER}") { pullRequests { totalCount } ${q}
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) { totalCount
      nodes { languages(first: 8, orderBy: {field: SIZE, direction: DESC}) { edges { size node { name } } } } } } }`);
  const all = new Map(), langs = new Map(), repos = new Map();
  const mix = { Commits: 0, 'Pull requests': 0, 'Code reviews': 0, Issues: 0, 'New repos': 0 };
  for (let y = y0; y <= y1; y++) {
    const c = u[`y${y}`];
    for (const w of c.contributionCalendar.weeks) for (const d of w.contributionDays) all.set(d.date, d.contributionCount);
    mix.Commits += c.totalCommitContributions; mix['Pull requests'] += c.totalPullRequestContributions;
    mix['Code reviews'] += c.totalPullRequestReviewContributions; mix.Issues += c.totalIssueContributions; mix['New repos'] += c.totalRepositoryContributions;
    // private repository names must never reach a public page
    for (const r of c.commitContributionsByRepository) if (!r.repository.isPrivate) repos.set(r.repository.name, (repos.get(r.repository.name) || 0) + r.contributions.totalCount);
  }
  for (const r of u.repositories.nodes) for (const e of r.languages.edges) langs.set(e.node.name, (langs.get(e.node.name) || 0) + e.size);
  const desc = (m) => [...m].sort((a, b) => b[1] - a[1]);
  return { all, mix, prs: u.pullRequests.totalCount, repoCount: u.repositories.totalCount, langs: desc(langs), repos: desc(repos) };
}

export function summarize(g) {
  const dates = [...g.all.keys()].sort();
  const from = dates.find((d) => g.all.get(d) > 0) || dates[0];
  const used = dates.filter((d) => d >= from);
  let longest = 0, run = 0, prev = null, best = from, active = 0, total = 0;
  const month = new Map(), year = new Map(), week = [0, 0, 0, 0, 0, 0, 0];
  for (let y = +from.slice(0, 4), m = +from.slice(5, 7) - 1, end = used[used.length - 1].slice(0, 7); ; m === 11 ? (y++, m = 0) : m++) {
    const k = `${y}-${String(m + 1).padStart(2, '0')}`; month.set(k, 0); year.set(String(y), 0); if (k >= end) break;
  }
  for (const d of used) {
    const n = g.all.get(d);
    if (n > 0) { run = prev && utc(d) - utc(prev) === 864e5 ? run + 1 : 1; prev = d; longest = Math.max(longest, run); active++; }
    if (n > g.all.get(best)) best = d;
    total += n; week[utc(d).getUTCDay()] += n;
    month.set(d.slice(0, 7), month.get(d.slice(0, 7)) + n); year.set(d.slice(0, 4), year.get(d.slice(0, 4)) + n);
  }
  // the streak is still alive if the last active day is today or yesterday
  const current = prev && utc(used[used.length - 1]) - utc(prev) <= 864e5 ? run : 0;
  return { from, used, total, active, best, bestN: g.all.get(best), longest, current, month: [...month], year: [...year], week };
}

// ---------------------------------------------------------------- hero
const SWEEP = 8;
function orbit(g, s, cx, cy, R0, R1) {
  const years = s.year.map(([y]) => y).slice(-6), gap = (R1 - R0) / years.length;
  const max = Math.max(1, s.bestN);
  const pt = (r, a) => `${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}`;
  const ang = (d) => { const y = d.slice(0, 4), len = (Date.UTC(+y + 1, 0, 1) - Date.UTC(+y, 0, 1)) / 864e5; return ((utc(d) - Date.UTC(+y, 0, 1)) / 864e5 / len) * 2 * Math.PI - Math.PI / 2; };
  let o = '';
  for (let m = 0; m < 12; m++) {
    const a = (m / 12) * 2 * Math.PI - Math.PI / 2, b = a + Math.PI / 12;
    o += `<path d="M${pt(R0, a)}L${pt(R1 + 3, a)}" stroke="${C.grid}"/>`;
    o += T(cx + (R1 + 15) * Math.cos(b), cy + (R1 + 15) * Math.sin(b) + 4, MON[m], { size: 10.5, fill: C.dim, a: 'middle' });
  }
  const N = years.length + 1;
  years.forEach((y, i) => { o += `<circle cx="${cx}" cy="${cy}" r="${r1(R0 + (i + 0.5) * gap)}" fill="none" stroke="${C.accent}" stroke-opacity=".16" stroke-width="${r1(gap)}" opacity="0">${turn(i + 1, N, 2.4)}</circle><circle cx="${cx}" cy="${cy}" r="${r1(R0 + i * gap)}" fill="none" stroke="${C.line}"/>`; });
  o += `<circle cx="${cx}" cy="${cy}" r="${R1}" fill="none" stroke="${C.line}" stroke-dasharray="1 5"/>`;
  // radar sweep
  let wedge = '';
  for (let k = 0; k < 14; k++) { const a = -(k * 4 * Math.PI) / 180, b = a - (4.4 * Math.PI) / 180; wedge += `<path d="M${pt(R0, a)}L${pt(R1, a)}A${R1} ${R1} 0 0 0 ${pt(R1, b)}L${pt(R0, b)}A${R0} ${R0} 0 0 1 ${pt(R0, a)}Z" fill="${C.accent}" fill-opacity="${r1((0.17 * (14 - k)) / 14 * 100) / 100}"/>`; }
  o += `<g class="sweep" style="transform-origin:${cx}px ${cy}px">${wedge}<path d="M${pt(R0, 0)}L${pt(R1, 0)}" stroke="${C.accent}" stroke-opacity=".8"/></g>`;
  for (const d of s.used) {
    const n = g.all.get(d), i = years.indexOf(d.slice(0, 4)); if (!n || i < 0) continue;
    const a = ang(d), r = R0 + i * gap, f = Math.sqrt(n / max);
    o += `<path class="lit" style="animation-delay:-${r1(SWEEP - ((((a % 6.2832) + 6.2832) % 6.2832) / 6.2832) * SWEEP)}s" d="M${pt(r + 1, a)}L${pt(r + 4 + (gap - 7) * f, a)}" stroke="${RAMP[f > 0.6 ? 4 : f > 0.3 ? 3 : 2]}" stroke-width="2.4" stroke-linecap="round"/>`;
  }
  const last = s.used[s.used.length - 1], p = pt(R0 + (years.length - 1) * gap, ang(last)).split(' ');
  o += `<circle class="ping" cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${C.text}"/><circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${C.text}"/>`;
  [['contributions', s.total], ...s.year.slice(-6).map(([y, n]) => [`in ${y}`, n])].forEach(([l, n], i) => {
    o += `<g opacity="${i ? 0 : 1}">${turn(i, N, 2.4)}${T(cx, cy + 5, fmt(n), { size: 25, w: 700, fill: C.text, a: 'middle' })}${T(cx, cy + 20, l, { size: 9.5, a: 'middle' })}</g>`; });
  return { o, years };
}
function hero(g, s, m) {
  const W = m ? 420 : 840, H = m ? 580 : 330, x = m ? 26 : 40;
  const { o, years } = m ? orbit(g, s, 210, 400, 44, 138) : orbit(g, s, 662, 165, 44, 136);
  const css = `.sweep{animation:sw ${SWEEP}s linear infinite}@keyframes sw{to{transform:rotate(360deg)}}
.lit{animation:lit ${SWEEP}s linear infinite}@keyframes lit{0%{opacity:1;stroke:#ffe3d3}12%{opacity:1}60%,100%{opacity:.5}}
.drift{animation:d1 11s ease-in-out infinite alternate}.d2{animation-name:d2;animation-duration:14s}.d3{animation-name:d3;animation-duration:9s}
@keyframes d1{from{transform:translate(-60px,-30px)}to{transform:translate(${m ? 160 : 360}px,60px)}}@keyframes d2{from{transform:translate(60px,40px)}to{transform:translate(-${m ? 150 : 340}px,-50px)}}@keyframes d3{from{transform:translate(0,50px) scale(.8)}to{transform:translate(90px,-60px) scale(1.25)}}
.mote{animation:mote linear infinite}@keyframes mote{0%{transform:translate(0,20px);opacity:0}15%,70%{opacity:.9}100%{transform:translate(26px,-${H}px);opacity:0}}`;
  const glow = (id, c, o1) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${o1}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
  const defs0 = glow('g1', '#ff7a45', 0.34) + glow('g2', '#7a3b8f', 0.38) + glow('g3', '#1f6f8b', 0.36);
  let b = `<ellipse class="drift" cx="${r1(W * 0.2)}" cy="${r1(H * 0.25)}" rx="${m ? 210 : 270}" ry="190" fill="url(#g1)"/><ellipse class="drift d2" cx="${r1(W * 0.8)}" cy="${r1(H * 0.75)}" rx="${m ? 230 : 310}" ry="210" fill="url(#g2)"/><ellipse class="drift d3" cx="${r1(W * 0.5)}" cy="${r1(H * 0.6)}" rx="${m ? 190 : 240}" ry="160" fill="url(#g3)"/>`;
  b += `<rect width="${W}" height="${H}" fill="${C.bg}" opacity=".34"/>`;
  for (let i = 0; i < 26; i++) b += `<circle class="mote" style="animation-duration:${r1(7 + ((i * 37) % 70) / 10)}s;animation-delay:-${r1(((i * 53) % 130) / 10)}s" cx="${(i * 131 + 17) % W}" cy="${H - 6}" r="${1 + (i % 3) * 0.6}" fill="${i % 3 ? '#cfd8e3' : C.accent}"/>`;
  const y = m ? 62 : 112, size = m ? 38 : 46, rs = m ? 18 : 20, roles = ['Software engineer', 'Data scientist', 'AI builder'];
  const defs = `${defs0}<linearGradient id="nm" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="260" y2="0" spreadMethod="pad"><stop offset="0" stop-color="${C.text}"/><stop offset=".5" stop-color="${C.accent}"/><stop offset="1" stop-color="${C.text}"/><animateTransform attributeName="gradientTransform" type="translate" values="-280 0;${m ? 480 : 640} 0;${m ? 480 : 640} 0" keyTimes="0;.6;1" dur="6s" repeatCount="indefinite"/></linearGradient>` +
    roles.map((t, i) => { const n = roles.length, w = r1(t.length * rs * 0.62 + 4), k = (f) => ((i + f) / n).toFixed(4), z = i ? ['0;', '0;'] : ['', ''], e = i === n - 1 ? ['', ''] : [';0', ';1'];
      return `<clipPath id="ty${i}"><rect x="${x}" y="${y + 12}" height="34" width="${i ? 0 : w}"><animate attributeName="width" dur="10.5s" repeatCount="indefinite" values="${z[0]}0;${w};${w};0${e[0]}" keyTimes="${z[1]}${k(0)};${k(0.35)};${k(0.85)};${k(1)}${e[1]}"/></rect></clipPath>`; }).join('');
  b += T(x, y, 'Agniva Mukherjee', { size, w: 700, fill: 'url(#nm)', ls: -0.8 });
  roles.forEach((t, i) => { b += `<g clip-path="url(#ty${i})">${T(x + 1, y + 36, t, { size: rs, fill: C.accent, mono: true, w: 600 })}</g>`; });
  b += T(x + 1, y + 64, m ? 'Full-stack, cloud, ML, embedded systems' : 'Full-stack, cloud, machine learning, embedded systems', { size: m ? 15 : 14.5 });
  const cap = [`Each ring is a year, ${years[0]} (inner) to ${years[years.length - 1]}.`, 'Each tick is a day I shipped. Longer means more.'];
  cap.forEach((l, i) => { b += T(x + 1, (m ? 158 : 268) + i * 19, l, { size: m ? 13.5 : 12.5, fill: C.dim }); });
  return svg(W, H, `Agniva Mukherjee: software engineer, data scientist, AI builder. Activity orbit of ${s.total} contributions since ${s.year[0][0]}.`, b + o, { css, defs });
}

// ---------------------------------------------------------------- activity dashboard
const head = (x, y, t, sub, w) => T(x, y, t, { size: 14, w: 600, fill: C.text }) + (sub ? T(x + w, y, sub, { size: 11.5, fill: C.dim, a: 'end' }) : '');
function hbars(x, y, w, rows, lab) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return rows.map(([n, v], i) => { const yy = y + i * 25, bw = w - lab - 42;
    return T(x, yy + 10, cut(n, Math.floor(lab / 7.8)), { size: 12.5 }) + R(x + lab, yy, bw, 11, RAMP[0], 3) + R(x + lab, yy, v ? Math.max(3, (v / max) * bw) : 0, 11, RAMP[3], 3, `class="rt" style="animation-delay:${i * 0.07}s"`) + `<g opacity="0">${turn(i, rows.length, 1.2)}${R(x + lab, yy, v ? Math.max(3, (v / max) * bw) : 0, 11, '#ffb38f', 3)}</g>` + T(x + w, yy + 10, fmt(v), { size: 12.5, w: 600, fill: C.text, a: 'end' }); }).join('');
}
function vbars(x, y, w, h, rows, every = 1) {
  const max = Math.max(1, ...rows.map((r) => r[1])), step = w / rows.length, bw = Math.min(26, step - 8);
  let o = `<path d="M${x} ${y + h + 0.5}H${x + w}" stroke="${C.line}"/>`;
  rows.forEach(([n, v], i) => { const cx = x + step * (i + 0.5), bh = v ? Math.max(3, (v / max) * (h - 18)) : 0;
    o += R(cx - bw / 2, y + h - bh, bw, bh, v === max ? C.accent : RAMP[2], 3, `class="up" style="animation-delay:${r1(i * 0.06)}s"`) + `<g opacity="0">${turn(i, rows.length, 1.2)}${R(cx - bw / 2, y + h - bh, bw, bh, '#ffb38f', 3)}</g>`;
    o += T(cx, y + h - bh - 6, fmt(v), { size: 11.5, w: 600, fill: v ? C.text : C.dim, a: 'middle' }); if (i % every === 0) o += T(cx, y + h + 17, n, { size: 11.5, fill: C.dim, a: 'middle' }); });
  return o;
}
function monthly(x, y, w, h, s) {
  const rows = s.month, max = Math.max(1, ...rows.map((r) => r[1])), top = Math.ceil(max / 20) * 20, step = w / rows.length, bw = Math.max(3, Math.min(14, step - 3));
  let o = '';
  for (let k = 0; k <= 2; k++) { const yy = y + h - (k / 2) * h; o += `<path d="M${x} ${r1(yy) + 0.5}H${x + w}" stroke="${k ? C.grid : C.line}"/>`; if (k) o += T(x, yy - 5, fmt((top * k) / 2), { size: 11, fill: C.dim }); }
  const peak = rows.findIndex((r) => r[1] === max);
  rows.forEach(([k, v], i) => { const cx = x + step * (i + 0.5), bh = v ? Math.max(2, (v / top) * h) : 0;
    if (v) o += R(cx - bw / 2, y + h - bh, bw, bh, i === peak ? C.accent : RAMP[3], Math.min(3, bw / 3), `class="up" style="animation-delay:${r1((i / rows.length) * 0.9)}s"`);
    // playhead: steps through every month and reads out its value
    o += `<g opacity="0">${turn(i, rows.length, 0.6)}${R(cx - step / 2, y - 6, step, h + 6, '#ffffff', 2, 'fill-opacity=".09"')}${v ? R(cx - bw / 2, y + h - bh, bw, bh, '#ffd0b8', Math.min(3, bw / 3)) : ''}${T(x + w, y - 34, `${MON[+k.slice(5) - 1]} ${k.slice(0, 4)}: ${fmt(v)}`, { size: 13, w: 600, fill: C.accent, a: 'end' })}</g>`;
    if (i === 0 || k.endsWith('-01')) { o += `<path d="M${r1(x + step * i) + 0.5} ${y + h}v6" stroke="${C.dim}"/>`; if (!(i === 0 && rows.slice(1, 5).some((r) => r[0].endsWith('-01')))) o += T(x + step * i + 5, y + h + 18, k.slice(0, 4), { size: 11.5, fill: C.dim }); } });
  const px = x + step * (peak + 0.5), a = px > x + w - 70 ? 'end' : px < x + 70 ? 'start' : 'middle';
  o += T(a === 'end' ? Math.min(px + bw / 2, x + w) : px, y + h - (max / top) * h - 7, `${fmt(max)} in ${MON[+rows[peak][0].slice(5) - 1]} ${rows[peak][0].slice(0, 4)}`, { size: 12, w: 600, fill: C.text, a });
  return o;
}
function heat(x, y, w, g, s, weeks) {
  const end = s.used[s.used.length - 1], e = utc(end), start = new Date(+e - ((weeks - 1) * 7 + e.getUTCDay()) * 864e5);
  const step = w / weeks, c = step - (step > 11 ? 2.6 : 2);
  const vals = [...g.all].filter(([d]) => utc(d) >= start).map((v) => v[1]).filter(Boolean).sort((a, b) => a - b);
  const q = (p) => vals[Math.floor((vals.length - 1) * p)] || 1, qs = [q(0.25), q(0.5), q(0.75)];
  let o = '', lastM = -1, lastX = -99;
  for (let i = 0; ; i++) {
    const d = new Date(+start + i * 864e5); if (d > e) break;
    const n = g.all.get(d.toISOString().slice(0, 10)) || 0, col = Math.floor(i / 7), xx = x + col * step;
    o += R(xx, y + 16 + (i % 7) * step, c, c, RAMP[n ? 1 + qs.filter((v) => n > v).length : 0], 2.2, n ? `class="beat" style="animation-delay:-${r1(3.2 - ((col * 0.06) % 3.2))}s"` : '');
    if (i % 7 === 0 && d.getUTCMonth() !== lastM) { lastM = d.getUTCMonth(); if (d.getUTCDate() <= 7 && xx - lastX > 28 && xx < x + w - 20) { o += T(xx, y + 8, MON[lastM], { size: 11, fill: C.dim }); lastX = xx; } }
  }
  return { o, h: 16 + 7 * step };
}
const LANG = [C.accent, '#c9d1db', '#8a4a30', '#77879b', '#3d4856']; // ordered shares, always labelled
function languages(x, y, w, g) {
  const sum = g.langs.reduce((a, l) => a + l[1], 0) || 1, top = g.langs.slice(0, 4), rest = sum - top.reduce((a, l) => a + l[1], 0);
  const rows = [...top, ...(rest > 0 ? [['Other', rest]] : [])]; let o = '', xx = x; const W = w - 2 * (rows.length - 1);
  rows.forEach(([n, v], i) => { const bw = Math.max(3, (v / sum) * W), p = (v / sum) * 100; o += R(xx, y, Math.min(bw, x + w - xx), 14, LANG[i], 2.5); xx += bw + 2;
    const yy = y + 38 + i * 21; o += R(x, yy - 9, 10, 10, LANG[i], 2.5) + T(x + 18, yy, n, { size: 12.5 }) + T(x + w, yy, p < 1 ? '<1%' : `${Math.round(p)}%`, { size: 12.5, w: 600, fill: C.text, a: 'end' }); });
  return o;
}
function activity(g, s, now, m) {
  const W = m ? 420 : 840, P = m ? 22 : 32, I = W - 2 * P; let y = 38, b = '';
  const rule = (yy) => `<path d="M${P} ${Math.round(yy)}.5H${W - P}" stroke="${C.line}"/>`;
  b += T(P, y, 'Activity', { size: 20, w: 700, fill: C.text }) + T(W - P, y, `updated ${stamp(now)}`, { size: 11.5, fill: C.dim, a: 'end' }) + live(P + 88, y - 7) + edge(W);
  const kpi = [[fmt(s.total), 'contributions'], [fmt(s.active), 'active days'], [fmt(g.mix.Commits), 'commits'], [fmt(g.repoCount), 'public repos'], [fmt(s.bestN), `best day, ${day(s.best)}`], [`${s.current} / ${s.longest}`, 'streak, now / best']];
  const cols = m ? 2 : 6, cw = I / cols; y += 44;
  kpi.forEach(([v, l], i) => { const x = P + (i % cols) * cw, yy = y + Math.floor(i / cols) * 58; b += T(x, yy, v, { size: 26, w: 700, fill: C.text }) + T(x, yy + 18, m || i !== 4 ? l : `best day`, { size: 12 }); });
  y += m ? 164 : 46; b += rule(y); y += 32;
  b += head(P, y, 'Contributions by month', '', I); y += 34; b += monthly(P, y, I, 130, s); y += 130 + 46;
  const ht = heat(P, y + 16, I, g, s, 53);
  b += head(P, y, 'Last 12 months, by day', '', I);
  RAMP.forEach((c, i) => { b += R(W - P - 34 - (5 - i) * 14, y - 9, 11, 11, c, 2.2); }); b += T(W - P - 110, y, 'less', { size: 11.5, fill: C.dim, a: 'end' }) + T(W - P, y, 'more', { size: 11.5, fill: C.dim, a: 'end' });
  b += ht.o; y += 16 + ht.h + 22; b += rule(y); y += 32;
  const mix = Object.entries(g.mix), wk = [1, 2, 3, 4, 5, 6, 0].map((d) => [['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d], s.week[d]]);
  const repos = g.repos.slice(0, 5), G = 40, w2 = m ? I : (I - G) / 2, x2 = m ? P : P + w2 + G;
  b += head(P, y, 'What the work is', 'all time', w2) + hbars(P, y + 18, w2, mix, 112); if (m) y += 18 + mix.length * 25 + 28;
  b += head(x2, y, 'Where the commits go', 'public repos', w2) + hbars(x2, y + 18, w2, repos, 150); y += 18 + (m ? Math.max(1, repos.length) : 5) * 25 + 28;
  const w3 = m ? I : (I - 2 * G) / 3, at = (i) => (m ? P : P + i * (w3 + G));
  b += head(at(0), y, 'By year', '', w3) + vbars(at(0), y + 14, w3, 106, s.year.slice(-6)); if (m) y += 170;
  b += head(at(1), y, 'By weekday', '', w3) + vbars(at(1), y + 14, w3, 106, wk); if (m) y += 170;
  b += head(at(2), y, 'Languages', 'share of code', w3) + languages(at(2), y + 18, w3, g); y += 18 + 38 + 4 * 21 + 24;
  return svg(W, Math.round(y), `Activity: ${s.total} contributions on ${s.active} days since ${day(s.from)}. ${g.mix.Commits} commits, ${g.repoCount} public repositories. Best day ${s.bestN} on ${day(s.best)}. Longest streak ${s.longest} days, current ${s.current}. By year: ${s.year.map((r) => r.join(' ')).join(', ')}. Top languages: ${g.langs.slice(0, 4).map((l) => l[0]).join(', ')}.`, b, { defs: EDGE });
}

// ---------------------------------------------------------------- projects with live status
async function check(site) {
  const t0 = Date.now();
  try {
    const res = await fetch(site.url, { signal: AbortSignal.timeout(70000), redirect: 'follow', headers: { 'User-Agent': 'profile-status-check' } });
    const ms = Date.now() - t0; await res.body?.cancel();
    return { ms, state: res.status >= 400 ? 'down' : ms > 5000 ? 'waking' : 'up', code: res.status };
  } catch { return { ms: Date.now() - t0, state: 'down', code: 0 }; }
}
const speed = (e) => (e.state === 'down' ? (e.code ? `HTTP ${e.code}` : 'no reply') : e.state === 'waking' ? `woke in ${r1(e.ms / 1000)} s` : e.ms >= 1000 ? `${r1(e.ms / 1000)} s` : `${e.ms} ms`);
function project(p, hist, m) {
  const W = m ? 420 : 840, H = m ? 158 : 96, P = m ? 22 : 32, X = m ? P : 560; let b = '';
  b += T(P, m ? 36 : 38, p.name, { size: 18, w: 700, fill: C.text });
  const lines = m ? wrap(p.desc, 52) : [p.desc]; lines.forEach((l, i) => { b += T(P, (m ? 58 : 60) + i * 18, l, { size: 13 }); });
  b += T(P, m ? 60 + lines.length * 18 + 2 : 80, p.stack, { size: 12, fill: C.dim });
  const main = p.sites[0] && hist[p.sites[0].key], last = main && main[main.length - 1]; let label = p.name;
  if (last) {
    const up = last.state !== 'down', c = up ? C.ok : C.bad, y = m ? 134 : 38; label += up ? ', online' : ', not responding';
    b += (up ? `<circle class="ping" cx="${X + 5}" cy="${y - 5}" r="4" fill="${c}"/>` : '') + `<circle cx="${X + 5}" cy="${y - 5}" r="4" fill="${c}"/>` + T(X + 18, y, up ? 'Online' : 'Not responding', { size: 13.5, w: 600, fill: C.text });
    b += m ? T(X + 72, y, up ? speed(last) : '', { size: 12, fill: C.dim }) : T(X, 60, speed(last), { size: 12.5 });
    if (!m && p.sites[1]) { const a = hist[p.sites[1].key].at(-1); b += T(X, 80, `${p.sites[1].label} ${a.state === 'down' ? 'not responding' : 'online'}, ${speed(a)}`, { size: 12, fill: C.dim }); }
    const h = main.slice(-20), ok = main.filter((e) => e.state !== 'down').length, x0 = W - P - 20 * 6 + 3, y0 = m ? 120 : 26;
    for (let k = 0; k < 20; k++) { const e = h[k - (20 - h.length)]; b += R(x0 + k * 6, y0, 3, 16, e ? (e.state === 'down' ? C.bad : C.ok) : C.line, 1.5) + `<g opacity="0">${turn(k, 20, 0.12)}${R(x0 + k * 6 - 0.5, y0 - 2, 4, 20, '#ffffff', 2)}</g>`; }
    if (!m) b += T(W - P, 60, `${ok} of ${main.length} check${main.length === 1 ? '' : 's'} passed`, { size: 12, fill: C.dim, a: 'end' });
  } else {
    const y = m ? 134 : 38; label += ', open source';
    b += `<circle cx="${X + 5}" cy="${y - 5}" r="3.5" fill="none" stroke="${C.mid}" stroke-width="1.6"/>` + T(X + 18, y, 'Open source', { size: 13.5, w: 600, fill: C.text });
  }
  return svg(W, H, `${label}. ${p.desc}. ${p.stack}`, b + edge(W, PROJECTS.indexOf(p) * 1.2), { defs: EDGE });
}

// ---------------------------------------------------------------- stack
function stack(m) {
  const W = m ? 420 : 840, P = m ? 22 : 32, all = STACK.flatMap((x) => x[1]); let b = '', y = 38, k = 0;
  for (const [n, items] of STACK) {
    b += T(P, y, n, { size: 13, fill: C.dim });
    const nb = '\u00a0', ls = wrap(items.map((i) => i.replace(/ /g, nb)).join(' '), m ? 36 : 66);
    if (m) y += 23;
    ls.forEach((l) => { b += `<text x="${m ? P : 210}" y="${y}" font-size="15" font-weight="600" fill="${C.text}">${l.split(' ').map((it) => `<tspan>${esc(it)}${turn(k++, all.length, 0.5, 'fill', C.accent, C.text)}</tspan>`).join(nb.repeat(5))}</text>`; y += 24; });
    y += 10;
  }
  return svg(W, y - 10, `Tech stack. ${STACK.map(([n, i]) => `${n}: ${i.join(', ')}`).join('. ')}`, b);
}

// ---------------------------------------------------------------- main
function write(name, make) {
  mkdirSync(OUT, { recursive: true });
  for (const m of [false, true]) writeFileSync(join(OUT, `${name}${m ? '-m' : ''}.svg`), make(m));
  console.log('wrote', name);
}
async function main() {
  const now = new Date(); let failed = false;
  write('stack', stack);
  let page = null;
  try { // if GitHub cannot be reached the previous panels stay as they are
    if (!TOKEN) throw new Error('GH_TOKEN is not set');
    const g = await fetchGitHub(), s = summarize(g);
    write('hero', (m) => hero(g, s, m)); write('activity', (m) => activity(g, s, now, m));
    page = { user: USER, updated: now.toISOString(), days: s.used.filter((d) => g.all.get(d)).map((d) => [d, g.all.get(d)]), from: s.from, to: s.used.at(-1), mix: g.mix, repos: g.repos.slice(0, 8), langs: g.langs.slice(0, 6), repoCount: g.repoCount };
    console.log(JSON.stringify({ total: s.total, active: s.active, year: s.year, mix: g.mix, repos: g.repos.slice(0, 6) }));
  } catch (e) { failed = true; console.error('GitHub panels not updated:', e.message); }
  let old = {}; if (existsSync(DATA)) try { old = JSON.parse(readFileSync(DATA, 'utf8')); } catch { /* start again */ }
  const hist = {};
  await Promise.all(PROJECTS.flatMap((p) => p.sites).map(async (site) => {
    hist[site.key] = [...(Array.isArray(old[site.key]) ? old[site.key] : []), { t: now.toISOString(), ...(await check(site)) }].slice(-48);
  }));
  const sorted = Object.fromEntries(Object.keys(hist).sort().map((k) => [k, hist[k]]));
  mkdirSync(dirname(DATA), { recursive: true }); writeFileSync(DATA, JSON.stringify(sorted, null, 1) + '\n');
  for (const p of PROJECTS) write(`project-${p.id}`, (m) => project(p, hist, m));
  if (page) {
    page.projects = PROJECTS.map((p) => ({ name: p.name, desc: p.desc, stack: p.stack, sites: p.sites.map((x) => ({ label: x.label || 'Site', url: x.url, history: hist[x.key].map((e) => [e.t, e.ms, e.state]) })) }));
    const dir = opt('docs', 'docs'); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'data.json'), JSON.stringify(page) + '\n');
  }
  // Link the interactive page from the README only while it is really being served.
  const readme = opt('readme', 'README.md'), mark = /<!--page-->[\s\S]*?<!--\/page-->/;
  if (existsSync(readme)) {
    const text = readFileSync(readme, 'utf8'), ok = (await check({ url: PAGE })).code === 200;
    const next = text.replace(mark, `<!--page-->${ok ? `\n<p align="center"><a href="${PAGE}"><img src="https://img.shields.io/badge/Open_the_interactive_version-FF7A45?style=for-the-badge" alt="Open the interactive version"/></a></p>\n` : ''}<!--/page-->`);
    if (next !== text) writeFileSync(readme, next); console.log('interactive page', ok ? 'linked' : 'not served yet');
  }
  if (failed) process.exitCode = 1; // show the run as failed, after saving what did work
}
main();
