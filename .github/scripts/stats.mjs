// Generates cyberpunk-styled stat cards for the profile README.
// Runs in GitHub Actions with GITHUB_TOKEN; no dependencies.
import { writeFileSync, mkdirSync } from "node:fs";

const USER = process.env.GH_USER || "0xmosta";
const TOKEN = process.env.GITHUB_TOKEN;

async function gql(query, variables = {}) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

const yearsQ = `query($login:String!){user(login:$login){createdAt contributionsCollection{contributionYears}}}`;
const yearQ = `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){
  totalCommitContributions totalPullRequestContributions totalIssueContributions totalPullRequestReviewContributions
  restrictedContributionsCount
  contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`;

const { user } = await gql(yearsQ, { login: USER });
const years = user.contributionsCollection.contributionYears;

let allTime = 0;
const allDays = [];
for (const y of years) {
  const from = `${y}-01-01T00:00:00Z`;
  const to = `${y}-12-31T23:59:59Z`;
  const d = await gql(yearQ, { login: USER, from, to });
  const c = d.user.contributionsCollection;
  allTime += c.contributionCalendar.totalContributions;
  for (const w of c.contributionCalendar.weeks) for (const day of w.contributionDays) allDays.push(day);
}

// Last 365 days
const now = new Date();
const to = now.toISOString();
const from = new Date(now.getTime() - 364 * 864e5).toISOString();
const last = (await gql(yearQ, { login: USER, from, to })).user.contributionsCollection;
const weeks = last.contributionCalendar.weeks.map((w) => w.contributionDays.reduce((a, d) => a + d.contributionCount, 0));
const lastYearTotal = last.contributionCalendar.totalContributions;

// Streaks
const today = now.toISOString().slice(0, 10);
const days = [...new Map(allDays.map((d) => [d.date, d.contributionCount])).entries()]
  .filter(([date]) => date <= today)
  .sort((a, b) => (a[0] < b[0] ? -1 : 1));
let longest = 0, run = 0;
for (const [, n] of days) { run = n > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
let current = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i][1] > 0) current++;
  else if (i === days.length - 1) continue; // today may still be empty
  else break;
}
const busiest = Math.max(...days.map((d) => d[1]));
const joinedYears = Math.floor((now - new Date(user.createdAt)) / (365.25 * 864e5));

const fmt = (n) => n.toLocaleString("en-US");
const C = { bg: "#0b0b14", y: "#fcee0a", c: "#00f0ff", r: "#ff003c", dim: "#8a8fa8" };
const font = `font-family="'Share Tech Mono',Menlo,Consolas,'Courier New',monospace"`;
const defs = `<defs>
  <pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="2" fill="#000" opacity="0.22"/></pattern>
  <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <style>.blink{animation:b 1s steps(1) infinite}@keyframes b{50%{opacity:0}}
  .grow{animation:g 1.2s ease-out both;transform-box:fill-box;transform-origin:bottom}@keyframes g{from{transform:scaleY(0)}to{transform:scaleY(1)}}
  .ring{animation:r 1.6s ease-out both}@keyframes r{from{stroke-dashoffset:${2 * Math.PI * 62}}}</style>
</defs>`;
const frame = (w, h) => `<path d="M2,2 H${w - 26} L${w - 2},26 V${h - 2} H26 L2,${h - 26} Z" fill="${C.bg}" stroke="${C.r}" stroke-width="2"/>
  <g stroke="${C.c}" stroke-width="3" fill="none" filter="url(#glow)"><path d="M12,40 V12 H40"/><path d="M${w - 12},${h - 40} V${h - 12} H${w - 40}"/></g>`;
const overlay = (w, h) => `<rect width="${w}" height="${h}" fill="url(#scan)"/>`;

// ---- stats card ----
{
  const W = 1200, H = 260;
  const stat = (x, y, label, value, color) => `
    <text x="${x}" y="${y}" ${font} font-size="14" fill="${C.dim}">${label}</text>
    <text x="${x}" y="${y + 40}" ${font} font-size="38" font-weight="700" fill="${color}" filter="url(#glow)">${value}</text>`;
  const R = 62, circ = 2 * Math.PI * R;
  const pct = Math.min(1, current / Math.max(longest, 1));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${defs}
  ${frame(W, H)}
  <path d="M40,30 H330 L346,46 H40 Z" fill="${C.y}"/>
  <text x="52" y="43" ${font} font-size="13" font-weight="700" fill="${C.bg}">// SYS.STATS ▸ ${USER.toUpperCase()}</text>
  ${stat(60, 90, "TOTAL_CONTRIBUTIONS", fmt(allTime), C.y)}
  ${stat(60, 170, "LAST_365_DAYS", fmt(lastYearTotal), C.c)}
  ${stat(330, 90, "PULL_REQUESTS / YR", fmt(last.totalPullRequestContributions), C.c)}
  ${stat(330, 170, "BUSIEST_DAY", fmt(busiest), C.y)}
  ${stat(600, 90, "LONGEST_STREAK", `${longest}d`, C.y)}
  ${stat(600, 170, "ON_GITHUB", `${joinedYears}y`, C.r)}
  <line x1="860" y1="60" x2="860" y2="220" stroke="${C.r}" stroke-width="1" opacity="0.6"/>
  <g transform="translate(1010,140)">
    <circle r="${R}" fill="none" stroke="#2a1020" stroke-width="10"/>
    <circle r="${R}" fill="none" stroke="${C.y}" stroke-width="10" stroke-linecap="butt" class="ring"
      stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - pct)}" transform="rotate(-90)" filter="url(#glow)"/>
    <text y="12" text-anchor="middle" ${font} font-size="40" font-weight="700" fill="${C.c}" filter="url(#glow)">${current}</text>
    <text y="-92" text-anchor="middle" ${font} font-size="14" fill="${C.r}">CURRENT_STREAK<tspan class="blink">_</tspan></text>
    <text y="40" text-anchor="middle" ${font} font-size="12" fill="${C.dim}">DAYS</text>
  </g>
  ${overlay(W, H)}
</svg>`;
  mkdirSync("assets", { recursive: true });
  writeFileSync("assets/stats.svg", svg);
}

// ---- activity card ----
{
  const W = 1200, H = 260;
  const x0 = 60, x1 = 1140, yb = 210, hmax = 130;
  const max = Math.max(...weeks, 1);
  const bw = (x1 - x0) / weeks.length;
  const bars = weeks.map((v, i) => {
    const h = Math.max(2, (v / max) * hmax);
    const color = v === max ? C.r : v > max * 0.5 ? C.y : C.c;
    return `<rect class="grow" style="animation-delay:${(i * 0.015).toFixed(3)}s" x="${(x0 + i * bw + 1).toFixed(1)}" y="${(yb - h).toFixed(1)}" width="${(bw - 3).toFixed(1)}" height="${h.toFixed(1)}" fill="${color}" opacity="${v ? 0.95 : 0.3}"/>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${defs}
  ${frame(W, H)}
  <path d="M40,30 H360 L376,46 H40 Z" fill="${C.c}"/>
  <text x="52" y="43" ${font} font-size="13" font-weight="700" fill="${C.bg}">// ACTIVITY.LOG ▸ LAST 52 WEEKS</text>
  <text x="1140" y="43" text-anchor="end" ${font} font-size="13" fill="${C.y}">PEAK: ${fmt(max)}/WEEK</text>
  <g stroke="${C.dim}" stroke-width="1" opacity="0.25">
    <line x1="${x0}" y1="${yb - hmax}" x2="${x1}" y2="${yb - hmax}"/><line x1="${x0}" y1="${yb - hmax / 2}" x2="${x1}" y2="${yb - hmax / 2}"/>
  </g>
  <g filter="url(#glow)">${bars}</g>
  <line x1="${x0}" y1="${yb}" x2="${x1}" y2="${yb}" stroke="${C.c}" stroke-width="1.5"/>
  <text x="${x0}" y="235" ${font} font-size="12" fill="${C.dim}">-52W</text>
  <text x="${x1}" y="235" text-anchor="end" ${font} font-size="12" fill="${C.dim}">NOW<tspan class="blink" fill="${C.y}">_</tspan></text>
  ${overlay(W, H)}
</svg>`;
  writeFileSync("assets/activity.svg", svg);
}
console.log({ allTime, lastYearTotal, longest, current, busiest });
