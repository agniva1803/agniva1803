#!/usr/bin/env node
// Builds the live widgets of the profile README as plain SVG files.
//   assets/skyline.svg  contribution skyline (one tower per day, last 12 months)
//   assets/stats.svg    lifetime contributions, streaks, repos, stars, languages
//   assets/status.svg   live uptime board for the deployed projects
// No dependencies. Needs Node 20+ (global fetch). Data comes from the GitHub API
// (token in GH_TOKEN) and from HTTP checks of the live sites.
//
//   node scripts/build-profile.mjs                  real run (what the workflow does)
//   node scripts/build-profile.mjs --sample --out /tmp/x   preview with made-up data
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const SAMPLE = flag('sample');
const OUT = opt('out', 'assets');
const DATA = opt('data', 'data/status-history.json');
const USER = process.env.PROFILE_USER || 'agniva1803';
const TOKEN = process.env.GH_TOKEN || '';

const SITES = [
  { name: 'GigFlow app', url: 'https://gig-flow-nu-one.vercel.app/' },
  { name: 'GigFlow API', url: 'https://gigflow-kn78.onrender.com/health' },
  { name: 'SpendWise AI', url: 'https://audit-eta-sepia.vercel.app/' },
  { name: 'Task Manager', url: 'https://fastapi-task-manager-znn3.onrender.com/' },
  { name: 'PenguinX-AI', url: 'https://penguin-x-ai.vercel.app/' },
];

const C = { bg: '#0d1117', panel: '#0f1424', line: '#ffffff1f', text: '#e7ebf7', dim: '#9aa4bf', orange: '#FF6B35', green: '#00E58B', amber: '#FACC15', red: '#F87171', blue: '#38BDF8' };
const FONT = `font-family="'Segoe UI', Ubuntu, 'Helvetica Neue', Arial, sans-serif"`;
const MONO = `font-family="'Fira Code', 'SFMono-Regular', Consolas, 'Liberation Mono', monospace"`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (x) => Math.round(x * 10) / 10;
const fmt = (n) => Number(n).toLocaleString('en-US');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const stamp = (d) => `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;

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

const DAYS = 'date contributionCount';
async function fetchGitHub() {
  const first = await gql(`{ user(login: "${USER}") { createdAt } }`);
  const startYear = new Date(first.user.createdAt).getUTCFullYear();
  const nowY = new Date().getUTCFullYear();
  const now = new Date().toISOString().slice(0, 19) + 'Z';
  let years = '';
  for (let y = startYear; y <= nowY; y++) {
    const to = y === nowY ? now : `${y}-12-31T23:59:59Z`;
    years += `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${to}") { contributionCalendar { totalContributions weeks { contributionDays { ${DAYS} } } } }\n`;
  }
  const d = await gql(`{ user(login: "${USER}") {
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    recent: contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { ${DAYS} } } } }
    ${years}
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, orderBy: {field: PUSHED_AT, direction: DESC}) {
      totalCount
      nodes { name pushedAt stargazerCount languages(first: 6, orderBy: {field: SIZE, direction: DESC}) { edges { size node { name color } } } }
    }
  } }`);
  const u = d.user;
  const flat = (cal) => cal.weeks.flatMap((w) => w.contributionDays);
  const all = new Map();
  for (let y = startYear; y <= nowY; y++) for (const day of flat(u[`y${y}`].contributionCalendar)) all.set(day.date, day.contributionCount);
  const recentDays = flat(u.recent.contributionCalendar);
  const langs = new Map();
  let stars = 0;
  for (const r of u.repositories.nodes) {
    stars += r.stargazerCount;
    for (const e of r.languages.edges) {
      const cur = langs.get(e.node.name) || { size: 0, color: e.node.color || '#888888' };
      cur.size += e.size; langs.set(e.node.name, cur);
    }
  }
  let latest = null;
  try {
    const ev = await fetch(`https://api.github.com/users/${USER}/events/public?per_page=30`, { headers: { Authorization: `bearer ${TOKEN}`, 'User-Agent': 'profile-widgets' } });
    if (ev.ok) {
      const push = (await ev.json()).find((e) => e.type === 'PushEvent' && e.repo && !e.repo.name.endsWith(`/${USER}`));
      if (push) latest = { repo: push.repo.name.split('/')[1], date: push.created_at.slice(0, 10) };
    }
  } catch { /* the ticker line is optional */ }
  return {
    followers: u.followers.totalCount, prs: u.pullRequests.totalCount, issues: u.issues.totalCount,
    repos: u.repositories.totalCount, stars, recentDays, all, latest,
    lifetime: [...all.values()].reduce((a, b) => a + b, 0),
    langs: [...langs].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.size - a.size),
  };
}

function sampleGitHub() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const days = []; const start = new Date(Date.UTC(2025, 11, 28)); start.setUTCDate(start.getUTCDate() - 7 * 52 - 3);
  for (let i = 0; i < 7 * 52 + 3; i++) {
    const d = new Date(start); d.setUTCDate(start.getUTCDate() + i);
    const burst = Math.sin(i / 23) > 0.2 ? 3 : 0.6;
    days.push({ date: d.toISOString().slice(0, 10), contributionCount: rnd() < 0.55 ? Math.floor(rnd() * 9 * burst) : 0 });
  }
  const all = new Map(days.map((d) => [d.date, d.contributionCount]));
  return { followers: 9, prs: 21, issues: 3, repos: 14, stars: 5, recentDays: days, all, lifetime: [...all.values()].reduce((a, b) => a + b, 0), latest: { repo: 'GigFlow', date: '2025-12-28' },
    langs: [{ name: 'TypeScript', size: 520, color: '#3178c6' }, { name: 'Python', size: 210, color: '#3572A5' }, { name: 'Java', size: 120, color: '#b07219' }, { name: 'JavaScript', size: 80, color: '#f1e05a' }, { name: 'CSS', size: 40, color: '#563d7c' }] };
}

function streaks(all) {
  const dates = [...all.keys()].sort();
  let longest = 0, run = 0, prev = null;
  for (const d of dates) {
    const has = all.get(d) > 0;
    if (!has) { run = 0; prev = d; continue; }
    const consecutive = prev && (new Date(d) - new Date(prev)) / 864e5 === 1 && all.get(prev) > 0;
    run = consecutive ? run + 1 : 1; prev = d; longest = Math.max(longest, run);
  }
  // current streak: walk back from the latest day; today may still be empty
  let cur = 0, i = dates.length - 1;
  if (i >= 0 && all.get(dates[i]) === 0) i--;
  while (i >= 0 && all.get(dates[i]) > 0) {
    cur++;
    if (i === 0 || (new Date(dates[i]) - new Date(dates[i - 1])) / 864e5 !== 1) break; // a missing day ends the streak
    i--;
  }
  return { current: cur, longest };
}

// ---------------------------------------------------------------- skyline
function skyline(g) {
  const days = g.recentDays;
  const max = Math.max(1, ...days.map((d) => d.contributionCount));
  const total = days.reduce((a, d) => a + d.contributionCount, 0);
  const first = new Date(days[0].date + 'T00:00:00Z');
  const weekOf = (d) => Math.floor((new Date(d + 'T00:00:00Z') - first) / 864e5 / 7 + (first.getUTCDay() / 7));
  const SW = 13, SD = 7, W = 10, DX = 4, DY = 3, X0 = 22, Y0 = 108;
  const shades = ['#2a3150', '#8a3a1c', '#c2501f', '#ee6428', '#ff9b57'];
  const level = (c) => (c === 0 ? 0 : Math.min(4, 1 + Math.floor((c / max) * 3.999)));
  const adj = (hex, f) => '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * f))).toString(16).padStart(2, '0')).join('');
  const cols = Math.max(...days.map((d) => weekOf(d.date))) + 1;
  const towers = days.map((d) => {
    const row = new Date(d.date + 'T00:00:00Z').getUTCDay(), col = weekOf(d.date);
    return { d, row, col, x: X0 + col * SW + (6 - row) * 3.2, y: Y0 + row * SD };
  }).sort((a, b) => a.row - b.row || a.col - b.col);
  let body = '';
  for (const t of towers) {
    const c = t.d.contributionCount, lv = level(c), base = shades[lv];
    const h = c === 0 ? 1.6 : 6 + 56 * Math.pow(c / max, 0.7);
    const top = `${n1(0)},${n1(-h)} ${W},${n1(-h)} ${W + DX},${n1(-h - DY)} ${DX},${n1(-h - DY)}`;
    const front = `<rect x="0" y="${n1(-h)}" width="${W}" height="${n1(h)}" fill="${adj(base, 0.85)}"/>`;
    const side = `<polygon points="${W},${n1(-h)} ${W + DX},${n1(-h - DY)} ${W + DX},${-DY} ${W},0" fill="${adj(base, 0.6)}"/>`;
    const topP = `<polygon points="${top}" fill="${adj(base, 1.15)}"/>`;
    const inner = `${front}${side}${topP}`;
    const title = `<title>${esc(t.d.date)}: ${c} contribution${c === 1 ? '' : 's'}</title>`;
    if (c === 0) { body += `<g transform="translate(${n1(t.x)} ${n1(t.y)})">${title}${inner}</g>`; continue; }
    const a = n1((t.col / cols) * 0.55), b = n1(a + 0.18);
    body += `<g transform="translate(${n1(t.x)} ${n1(t.y)})">${title}<g><animateTransform attributeName="transform" type="scale" values="1 0;1 0;1 1;1 1" keyTimes="0;${a};${b};1" dur="4s" begin="0s" fill="freeze" calcMode="spline" keySplines="0 0 1 1;.2 .9 .2 1;0 0 1 1"/>${inner}</g></g>`;
  }
  const width = 780, height = 176;
  const stars = [[40, 18], [150, 30], [300, 14], [470, 26], [620, 16], [730, 34]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="1.3" fill="#fff"><animate attributeName="opacity" values="0.15;0.9;0.15" dur="${3 + i}s" repeatCount="indefinite"/></circle>`).join('');
  const latest = g.latest ? `   ·   latest push: ${esc(g.latest.repo)}, ${esc(g.latest.date)}` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Contribution skyline: ${total} contributions in the last 12 months. Each tower is one day.">
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1020"/><stop offset="1" stop-color="#241209"/></linearGradient>
<linearGradient id="scan" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.orange}" stop-opacity="0"/><stop offset="0.5" stop-color="${C.orange}" stop-opacity="0.22"/><stop offset="1" stop-color="${C.orange}" stop-opacity="0"/></linearGradient>
<clipPath id="r"><rect width="${width}" height="${height}" rx="16"/></clipPath></defs>
<g clip-path="url(#r)"><rect width="${width}" height="${height}" fill="url(#sky)"/>${stars}
<rect y="0" width="90" height="${height}" fill="url(#scan)"><animate attributeName="x" values="-90;${width}" dur="7s" repeatCount="indefinite"/></rect>
${body}
<text x="22" y="${height - 12}" font-size="12.5" fill="${C.dim}" ${FONT}>${fmt(total)} contributions in the last 12 months · each tower is one day${latest}</text></g>
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="16" fill="none" stroke="#ffffff" stroke-opacity="0.14"/></svg>`;
}

// ---------------------------------------------------------------- stats
function statsSvg(g) {
  const s = streaks(g.all);
  const last12 = g.recentDays.reduce((a, d) => a + d.contributionCount, 0);
  const tiles = [
    ['Lifetime contributions', fmt(g.lifetime), C.orange], ['Last 12 months', fmt(last12), C.green],
    ['Current streak', `${s.current} day${s.current === 1 ? '' : 's'}`, C.blue], ['Longest streak', `${s.longest} day${s.longest === 1 ? '' : 's'}`, '#A78BFA'],
    ['Public repos', fmt(g.repos), C.text], ['Stars earned', fmt(g.stars), C.amber],
  ];
  let t = '';
  tiles.forEach(([label, val, col], i) => {
    const x = 18 + (i % 2) * 204, y = 44 + Math.floor(i / 2) * 50;
    t += `<rect x="${x}" y="${y}" width="196" height="42" rx="10" fill="#ffffff" fill-opacity="0.04" stroke="#ffffff" stroke-opacity="0.1"/><text x="${x + 12}" y="${y + 15}" font-size="10.5" fill="${C.dim}" ${FONT}>${esc(label)}</text><text x="${x + 12}" y="${y + 35}" font-size="20" font-weight="700" fill="${col}" ${FONT}>${esc(val)}</text>`;
  });
  const top = g.langs.slice(0, 4), sum = g.langs.reduce((a, l) => a + l.size, 0) || 1;
  let x = 18, bar = '', leg = '', lx = 18;
  for (const l of top) {
    const w = Math.max(3, (l.size / sum) * 394);
    bar += `<rect x="${n1(x)}" y="206" width="${n1(w)}" height="8" fill="${esc(l.color)}"/>`; x += w;
    const label = `${l.name} ${Math.round((l.size / sum) * 100)}%`;
    leg += `<circle cx="${lx + 4}" cy="228" r="4" fill="${esc(l.color)}"/><text x="${lx + 13}" y="232" font-size="11" fill="${C.dim}" ${FONT}>${esc(label)}</text>`; lx += 26 + label.length * 6;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="430" height="246" viewBox="0 0 430 246" role="img" aria-label="GitHub stats: ${fmt(g.lifetime)} lifetime contributions, ${s.current}-day current streak, ${s.longest}-day longest streak, ${g.repos} public repos, ${g.stars} stars.">
<rect x="0.5" y="0.5" width="429" height="245" rx="16" fill="${C.panel}" stroke="#ffffff" stroke-opacity="0.14"/>
<text x="18" y="28" font-size="12" font-weight="700" letter-spacing="1.6" fill="${C.orange}" ${FONT}>BY THE NUMBERS</text>
<text x="412" y="28" text-anchor="end" font-size="11" fill="${C.dim}" ${FONT}>${fmt(g.followers)} followers · ${fmt(g.prs)} PRs</text>
${t}
<text x="18" y="198" font-size="11" font-weight="700" letter-spacing="1.4" fill="${C.dim}" ${FONT}>TOP LANGUAGES</text>
<clipPath id="lb"><rect x="18" y="206" width="394" height="8" rx="4"/></clipPath><g clip-path="url(#lb)">${bar}</g>${leg}</svg>`;
}

// ---------------------------------------------------------------- live status
async function check(site) {
  const t0 = Date.now();
  try {
    const res = await fetch(site.url, { signal: AbortSignal.timeout(70000), redirect: 'follow', headers: { 'User-Agent': 'profile-status-check' } });
    const ms = Date.now() - t0;
    if (res.status >= 400) return { ms, state: 'down', code: res.status };
    return { ms, state: ms > 5000 ? 'waking' : 'up', code: res.status };
  } catch { return { ms: Date.now() - t0, state: 'down', code: 0 }; }
}

function sampleChecks() {
  return SITES.map((s, i) => ({ ms: [140, 38000, 210, 41000, 180][i], state: i % 2 ? 'waking' : 'up', code: 200 }));
}

function statusSvg(sites, now) {
  const col = { up: C.green, waking: C.amber, down: C.red };
  const word = { up: 'ONLINE', waking: 'WAKING', down: 'DOWN' };
  let rows = '';
  sites.forEach((s, i) => {
    const y = 48 + i * 36, last = s.history[s.history.length - 1], c = col[last.state];
    const time = last.state === 'down' ? (last.code ? `HTTP ${last.code}` : 'no reply') : last.ms >= 1000 ? `${n1(last.ms / 1000)} s` : `${last.ms} ms`;
    const pulse = last.state === 'up' ? `<circle cx="26" cy="${y}" r="5" fill="${c}"><animate attributeName="r" values="4;8;4" dur="2.4s" repeatCount="indefinite"/><animate attributeName="opacity" values="0.9;0;0.9" dur="2.4s" repeatCount="indefinite"/></circle>` : '';
    const hist = s.history.slice(-24);
    let bars = '';
    hist.forEach((h, k) => {
      const bh = h.state === 'down' ? 14 : Math.max(3, Math.min(14, 3 + Math.log10(Math.max(h.ms, 50) / 50) * 5));
      bars += `<rect x="${n1(412 - (hist.length - k) * 3.4)}" y="${n1(y + 7 - bh)}" width="2.4" height="${n1(bh)}" rx="1" fill="${col[h.state]}" fill-opacity="${k === hist.length - 1 ? 1 : 0.65}"/>`;
    });
    rows += `${pulse}<circle cx="26" cy="${y}" r="4" fill="${c}"/><text x="40" y="${y + 4.5}" font-size="14" font-weight="600" fill="${C.text}" ${FONT}>${esc(s.name)}</text>` +
      `<text x="158" y="${y + 4}" font-size="11.5" font-weight="700" fill="${c}" ${MONO}>${word[last.state]}</text><text x="222" y="${y + 4}" font-size="11.5" fill="${C.dim}" ${MONO}>${esc(time)}</text>${bars}`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="430" height="246" viewBox="0 0 430 246" role="img" aria-label="Live status of my deployed projects, checked ${stamp(now)}: ${sites.map((s) => `${s.name} ${word[s.history[s.history.length - 1].state].toLowerCase()}`).join(', ')}.">
<rect x="0.5" y="0.5" width="429" height="245" rx="16" fill="${C.panel}" stroke="#ffffff" stroke-opacity="0.14"/>
<text x="18" y="28" font-size="12" font-weight="700" letter-spacing="1.6" fill="${C.green}" ${FONT}>LIVE SYSTEMS</text>
<text x="412" y="28" text-anchor="end" font-size="11" fill="${C.dim}" ${FONT}>checked ${stamp(now)}</text>
${rows}
<text x="18" y="232" font-size="10.5" fill="${C.dim}" ${FONT}>Real HTTP checks every 6 h · WAKING = free host asleep (~40 s)</text></svg>`;
}

// ---------------------------------------------------------------- main
function write(name, svg) {
  const p = join(OUT, name); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, svg);
  console.log(`wrote ${p} (${svg.length} bytes)`);
}

async function main() {
  const now = new Date();
  let failed = 0;
  // 1) GitHub-backed widgets. If the API call fails, keep the existing files.
  try {
    if (!SAMPLE && !TOKEN) throw new Error('GH_TOKEN is not set');
    const g = SAMPLE ? sampleGitHub() : await fetchGitHub();
    write('skyline.svg', skyline(g)); write('stats.svg', statsSvg(g));
  } catch (e) { failed++; console.error('GitHub widgets not updated:', e.message); }
  // 2) Live status board with history.
  try {
    const results = SAMPLE ? sampleChecks() : await Promise.all(SITES.map(check));
    let hist = {};
    if (!SAMPLE && existsSync(DATA)) { try { hist = JSON.parse(readFileSync(DATA, 'utf8')); } catch { hist = {}; } }
    const sites = SITES.map((s, i) => {
      const prev = Array.isArray(hist[s.name]) ? hist[s.name] : [];
      const entry = { t: now.toISOString(), ...results[i] };
      return { name: s.name, history: [...prev, entry].slice(-48) };
    });
    if (!SAMPLE) { mkdirSync(dirname(DATA), { recursive: true }); writeFileSync(DATA, JSON.stringify(Object.fromEntries(sites.map((s) => [s.name, s.history])), null, 1) + '\n'); }
    write('status.svg', statusSvg(sites, now));
    for (const s of sites) { const l = s.history[s.history.length - 1]; console.log(`${s.name}: ${l.state} ${l.ms}ms HTTP ${l.code}`); }
  } catch (e) { failed++; console.error('Status board not updated:', e.message); }
  if (failed === 2) process.exit(1);
}
main();
