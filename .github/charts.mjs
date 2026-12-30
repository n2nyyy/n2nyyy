import fs from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
const root = "assets/";
const owner = "n2nyyy";
const projects = ["Deceit", "infosoft-exam"];
async function fetchPublic(url) {
  const headers = { "Accept-Language": "en-US", "User-Agent": "n2nyyy-profile" };
  if (url.startsWith("https://api.github.com/") && process.env.GH_TOKEN) {
    headers.Authorization = "Bearer " + process.env.GH_TOKEN;
  }
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw Error(url + " returned " + response.status);
      return await response.text();
    } catch (error) {
      if (attempt === 3) throw error;
      await delay(attempt * 3000);
    }
  }
}
async function api(path) {
  return JSON.parse(await fetchPublic("https://api.github.com/" + path));
}
async function publicRepos() {
  const results = [];
  for (let page = 1; ; page++) {
    const batch = await api(
      "users/" + owner + "/repos?type=owner&per_page=100&page=" + page,
    );
    results.push(...batch.filter(repo => !repo.private));
    if (batch.length < 100) return results;
  }
}
const [html, repos, ...languages] = await Promise.all([
  fetchPublic("https://github.com/users/" + owner + "/contributions"),
  publicRepos(),
  ...projects.map((name) => api("repos/" + owner + "/" + name + "/languages")),
]);
const totals = new Map();
for (const project of languages) {
  for (const [language, size] of Object.entries(project)) {
    totals.set(language, (totals.get(language) || 0) + size);
  }
}
const langs = [...totals].sort((a, b) => b[1] - a[1]);
if (!langs.length) throw Error("No languages returned");
if (langs.length > 4)
  langs.push([
    "Other",
    langs.splice(3).reduce((sum, item) => sum + item[1], 0),
  ]);

const red = "#ff343e",
  white = "#fff3ee",
  dim = "#c6a9ae";

const counts = new Map(
  [
    ...html.matchAll(
      /for="(contribution-day-component-\d+-\d+)"[^>]*>(No|[\d,]+) contributions? on/g,
    ),
  ].map((m) => [m[1], Number(m[2].replaceAll(",", "")) || 0]),
);
const days = [
  ...html.matchAll(
    /data-date="([\d-]+)" id="(contribution-day-component-(\d)-(\d+))" data-level="(\d)"/g,
  ),
]
  .map((m) => ({
    date: m[1],
    day: +m[3],
    week: +m[4],
    level: +m[5],
    count: counts.get(m[2]),
  }))
  .sort((a, b) => a.date.localeCompare(b.date));
if (
  days.length > 373 ||
  days.some((d) => d.count === undefined) ||
  days.length < 365
)
  throw Error("Invalid calendar");
const total = days.reduce((s, d) => s + d.count, 0);
const active = days.filter((d) => d.count).length;
let run = 0,
  best = 0;
for (const d of days) {
  run = d.count ? run + 1 : 0;
  best = Math.max(run, best);
}
const date = days.at(-1).date;

const bytes = langs.reduce((s, l) => s + l[1], 0);
const colors = ["#f41c28", "#ffeae1", "#f78582", "#963248"];
const splits = langs.map((l, i) =>
  Math.round(
    (100 * langs.slice(0, i + 1).reduce((s, a) => s + a[1], 0)) / bytes,
  ),
);
const shares = splits.map((s, i) => s - (splits[i - 1] || 0));
console.log({ total, active, best, date, shares });
const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const rect = (x, y, w, h, c, r = 1) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" rx="' +
  r +
  '" fill="' +
  c +
  '"/>';
const txt = (x, y, t, size = 18, c = white, b = 500) =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" font-size="' +
  size +
  '" font-weight="' +
  b +
  '" fill="' +
  c +
  '">' +
  esc(t) +
  "</text>";
const anim = (type, delay, child) =>
  '<g style="animation:' +
  type +
  " 9s " +
  delay.toFixed(2) +
  's infinite both;transform-origin:center;transform-box:fill-box">' +
  child +
  "</g>";
const title = (x, y, t, sub = "") =>
  rect(x, y - 14, 13, 13, red, 2) +
  txt(x + 25, y, t, 23, white, 700) +
  txt(x + 40 + t.length * 14, y, sub, 16, dim);
const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
function save(name, w, h, body) {
  const css = `text{font-family:Consolas,'Liberation Mono',monospace}
@keyframes reveal{0%{opacity:.6;transform:translateY(5px)}6%,95%{opacity:1;transform:translateY(0)}100%{opacity:.6;transform:translateY(5px)}}
@keyframes flip{0%,1%{transform:scaleX(.05);opacity:.55}6%,95%{transform:scaleX(1);opacity:1}100%{transform:scaleX(.05);opacity:.25}}
@keyframes glow{0%,100%{opacity:.42}7%,86%{opacity:1}94%{opacity:.82}}
@keyframes light{0%,100%{opacity:.33}5%,96%{opacity:1}}
@keyframes noise{0%,100%{opacity:.9}5%,96%{opacity:0}}
@keyframes blink{0%,100%{opacity:.2}10%,70%{opacity:1}}
@media(prefers-reduced-motion:reduce){g[style]{animation:none!important}g[style*="noise"]{opacity:0}}`;
  fs.writeFileSync(
    root + name + ".svg",
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="0 0 ' +
      w +
      " " +
      h +
      '"><style>' +
      css +
      "</style>" +
      rect(1, 1, w - 2, h - 2, "#10070b", 17) +
      body +
      "</svg>",
  );
}
const letters = {
  A: "01110100011000111111100011000110001",
  N: "10001110011010110101100111000110001",
  T: "11111001000010000100001000010000100",
  H: "10001100011000111111100011000110001",
  O: "01110100011000110001100011000101110",
  Y: "10001100010101000100001000010000100",
};

for (const mobile of [false, true]) {
  const w = mobile ? 500 : 960,
    suffix = mobile ? "-small" : "";
  const out = (key, h, body) => save("grid-" + key + suffix, w, h, body);

  let stats = title(27, 41, "stats", "log scale");
  const metrics = [
    ["contribs", total],
    ["days", active],
    ["repos", repos.length],
    ["original", repos.filter((r) => !r.fork).length],
  ];
  metrics.forEach(([label, n], i) => {
    const x = 34 + i * 115,
      bars = Math.round(
        (12 * Math.log(1 + n)) / Math.log(1 + Math.max(total, repos.length, 1)),
      );
    stats += seq(bars, (j) =>
      anim(
        "light",
        j * 0.078 + i * 0.09,
        rect(
          x,
          217 - j * 11,
          79,
          9,
          j === bars - 1 ? "#ff9390" : j < 4 ? "#87121f" : "#e62432",
          1,
        ),
      ),
    );
    stats +=
      txt(x, 219 - bars * 11, n, 22, white, 700) + txt(x, 251, label, 16, dim);
  });
  const lx = mobile ? 27 : 511,
    ly = mobile ? 290 : 0;
  stats += title(lx, ly + 41, "languages");
  stats += seq(100, (i) =>
    anim(
      "light",
      i * 0.012,
      rect(
        lx + (i % 10) * 18,
        ly + 66 + Math.floor(i / 10) * 18,
        16,
        16,
        colors[splits.findIndex((v) => v > i)],
      ),
    ),
  );
  langs.forEach(([k], i) => {
    stats +=
      rect(lx + 203, ly + 81 + i * 39, 12, 12, colors[i]) +
      txt(
        lx + 225,
        ly + 93 + i * 39,
        k.length > 13 ? k.slice(0, 12) + "…" : k,
        Math.min(17, Math.floor(200 / Math.min(k.length, 13))),
      ) +
      txt(lx + 375, ly + 93 + i * 39, shares[i] + "%", 17, dim);
  });
  stats += txt(lx, ly + 269, "By code size across both projects", 16, dim);
  out("stats", ly + 295, stats);
  let graph = title(27, 42, "streak", date);
  const pitch = mobile ? 8.4 : 16;
  const levels = ["#30141b", "#7f1724", "#bd1929", "#fb3540", "#ffa39b"];
  const lastMonth = new Set();
  days.forEach((d) => {
    const x = 26 + d.week * pitch;
    if (d.date.endsWith("-01") && !lastMonth.has(d.date.slice(0, 7))) {
      lastMonth.add(d.date.slice(0, 7));
      if (d.week < 52)
        graph += txt(
          x,
          78,
          new Date(d.date).toLocaleString("en", {
            month: "short",
            timeZone: "UTC",
          }),
          mobile ? 10 : 15,
          dim,
        );
    }
    graph += anim(
      "light",
      d.week * 0.029,
      rect(x, 91 + d.day * pitch, pitch - 1.7, pitch - 1.7, levels[d.level]),
    );
  });
  const bottom = mobile ? 187 : 239;
  graph +=
    txt(26, bottom, total + " contributions", mobile ? 16 : 20, white, 700) +
    txt(
      mobile ? 222 : 392,
      bottom,
      "Longest streak  " + best + " days",
      mobile ? 16 : 20,
      "#ff8585",
    );
  out("activity", bottom + 28, graph);

  let footer =
    txt(27, 42, "$", 24, red, 700) +
    [..."git push origin main"]
      .map((c, i) =>
        anim("light", i * 0.044, txt(51 + i * 14, 42, c, 23, white, 700)),
      )
      .join("");
  footer += anim(
    "reveal",
    0.65,
    txt(
      27,
      79,
      "Writing objects: 100% (" + total + "/" + total + "), done.",
      mobile ? 16 : 19,
      dim,
    ),
  );
  const blocks = mobile ? 27 : 54;
  footer += seq(blocks, (i) =>
    anim(
      "light",
      (i * 1.65) / blocks,
      rect(
        27 + i * (mobile ? 10 : 13),
        104,
        mobile ? 8 : 11,
        13,
        i > blocks * 0.8 ? "#ff9390" : red,
      ),
    ),
  );
  footer += anim(
    "reveal",
    1.6,
    txt(mobile ? 309 : 754, 116, "Up to date", mobile ? 16 : 19, "#ff9390"),
  );
  out("push", 146, footer);
}

const readme = fs.readFileSync("README.md", "utf8");
function describe(markdown, key, description) {
  const pattern = new RegExp(
    '(<img src="assets/grid-' + key + '[.]svg"[^>]*alt=")[^"]*"',
  );
  if (!pattern.test(markdown)) throw Error("Missing panel " + key);
  return markdown.replace(
    pattern,
    (_, prefix) => prefix + esc(description).replaceAll('"', "&quot;") + '"',
  );
}
const summary =
  total +
  " public contributions on " +
  active +
  " days, " +
  repos.length +
  " repositories including " +
  repos.filter((r) => !r.fork).length +
  " originals. Project languages by size: " +
  langs.map(([name], i) => name + " " + shares[i] + "%").join(", ") +
  ".";
const activity =
  "Public contributions through " +
  date +
  ". Longest streak of " +
  best +
  " days.";
fs.writeFileSync(
  "README.md",
  describe(describe(readme, "stats", summary), "activity", activity),
);
