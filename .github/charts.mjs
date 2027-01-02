import fs from "node:fs";
import { detectStack, renderStack } from "./stack.mjs";
import { setTimeout as delay } from "node:timers/promises";
const root = "assets/";
const owner = "n2nyyy";
async function fetchPublic(url) {
  const headers = {
    "Accept-Language": "en-US",
    "User-Agent": "n2nyyy-profile",
  };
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
    results.push(...batch.filter((repo) => !repo.private));
    if (batch.length < 100) return results;
  }
}
const [html, repos] = await Promise.all([
  fetchPublic("https://github.com/users/" + owner + "/contributions"),
  publicRepos(),
]);
const projects = repos.toSorted(
  (a, b) =>
    (b.pushed_at ?? "").localeCompare(a.pushed_at ?? "") ||
    a.name.localeCompare(b.name),
);
const repoLanguages = new Map();
for (const repo of repos) {
  repoLanguages.set(
    repo.name,
    await api(`repos/${owner}/${repo.name}/languages`),
  );
}
const repositoriesWithActivity = projects.filter(
  (repo) => repo.pushed_at && (repo.size || Object.keys(repoLanguages.get(repo.name)).length),
);
const clean = (text) =>
  text
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
async function recentCommits() {
  const entries = [];
  for (const repo of repositoriesWithActivity) {
    // A repository last pushed before the third entry cannot contain a newer push.
    if (entries.length >= 3 && repo.pushed_at < entries[2].date) break;
    for (let page = 1; ; page++) {
      const batch = await api(
        `repos/${owner}/${repo.name}/commits?author=${owner}&per_page=30&page=${page}`,
      );
      const direct = batch.filter((item) => item.parents.length < 2);
      for (const { sha, commit } of direct) {
        const subject =
          clean(commit.message.split("\n")[0]) || "Updated project";
        entries.push({
          sha: sha.slice(0, 7),
          repo: repo.name,
          subject,
          date: commit.committer.date,
        });
      }
      entries.sort((a, b) => b.date.localeCompare(a.date));
      if (
        batch.length < 30 ||
        (entries.length >= 3 &&
          batch.at(-1).commit.committer.date <= entries[2].date)
      )
        break;
    }
  }
  return entries.slice(0, 3);
}
const recent = await recentCommits();
const candidates = repositoriesWithActivity.filter(
  (repo) => repo.name !== owner && !repo.fork && !repo.archived,
);
const stack = await detectStack(candidates, repoLanguages, api);
console.log("Detected technologies", stack);
const totals = new Map();
for (const languages of repoLanguages.values()) {
  for (const [language, size] of Object.entries(languages)) {
    totals.set(language, (totals.get(language) || 0) + size);
  }
}
const langs = [...totals].sort((a, b) => b[1] - a[1]);
if (langs.length > 4)
  langs.push([
    "Other",
    langs.splice(3).reduce((sum, item) => sum + item[1], 0),
  ]);

const mint = "#9be9be",
  white = "#f7ebdc",
  dim = "#c2b6cf";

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
const colors = ["#a8dfbd", "#ffd099", "#ae96d9", "#697bad"];
const splits = langs.map((l, i) =>
  Math.round(
    (100 * langs.slice(0, i + 1).reduce((s, a) => s + a[1], 0)) / bytes,
  ),
);
const shares = splits.map((s, i) => s - (splits[i - 1] || 0));
console.log({ total, active, best, date, shares, publicRepos: repoLanguages.size, bytes });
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
  rect(x, y - 14, 13, 13, mint, 2) +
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
      rect(1, 1, w - 2, h - 2, "#171327", 17) +
      body +
      "</svg>",
  );
}
function clip(text, limit) {
  const letters = Array.from(text);
  return letters.length <= limit
    ? text
    : letters.slice(0, limit - 1).join("") + "…";
}
function logPanel(mobile) {
  const spacing = mobile ? 91 : 59;
  let content = title(27, 42, "about", "git log --no-merges");
  if (!recent.length)
    return content + txt(27, 92, "No recent public commits", 18, dim);
  content += rect(37, 82, 3, spacing * (recent.length - 1), "#62517b");
  recent.forEach((entry, i) => {
    const y = 88 + i * spacing;
    const label = clip(entry.repo, mobile ? 16 : 19);
    const heading =
      rect(30, y - 13, 17, 17, mint, 3) +
      (i === 0 ? rect(33, y - 10, 11, 11, "#171327") : "") +
      txt(65, y, entry.sha, 17, dim) +
      txt(156, y, label, 18, mint, 700) +
      txt(mobile ? 365 : 822, y, entry.date.slice(0, 10), 16, dim);
    const firstLine = clip(entry.subject, mobile ? 39 : 73);
    let message = txt(65, y + 25, firstLine, 17);
    if (mobile && firstLine !== entry.subject) {
      const split =
        firstLine.lastIndexOf(" ") > 18 ? firstLine.lastIndexOf(" ") : 38;
      message =
        txt(
          65,
          y + 25,
          Array.from(entry.subject).slice(0, split).join(""),
          17,
        ) +
        txt(
          65,
          y + 48,
          clip(Array.from(entry.subject).slice(split).join("").trim(), 39),
          17,
        );
    }
    content += anim("reveal", i * 0.22, heading + message);
  });
  return content;
}
const defaults = new Map([
  ["Deceit", "A floating Windows panel for questions during live demos."],
  ["infosoft-exam", "Alexis · Schedule visits, track equipment and bill clients."],
]);
function card(repo, index) {
  const name = repo.name;
  const fallback = defaults.get(name) ||
    (repo.language ? repo.language + " project" : "View the repository on GitHub.");
  const description = clean(repo.description || fallback);
  const lines = [];
  let rest = description;
  while (rest && lines.length < 2) {
    const line = clip(rest, 35);
    if (line === rest || lines.length === 1) {
      lines.push(line);
      break;
    }
    const cut = line.lastIndexOf(" ") > 12 ? line.lastIndexOf(" ") : 34;
    lines.push(Array.from(rest).slice(0, cut).join(""));
    rest = Array.from(rest).slice(cut).join("").trim();
  }
  const languages = Object.keys(repoLanguages.get(name)).slice(0, 3).join(" / ");
  const tags = [
    repo.archived && "Archived",
    repo.fork && "Fork",
    name === owner && "Profile",
    languages || repo.language,
  ].filter(Boolean).join(" · ") || "Public repository";
  const created = repo.created_at?.slice(0, 10);
  const fontSize = Math.min(25, Math.floor(614 / Math.min(33, name.length)));
  const body =
    txt(24, 42, clip(name, 33), fontSize, mint, 700) +
    txt(430, 42, "↗", 22) +
    anim(
      "reveal",
      0.15 + (index % 10) * 0.18,
      lines.map((line, i) => txt(24, 86 + 26 * i, line, 18)).join(""),
    ) +
    rect(24, 155, 11, 11, mint) +
    txt(
      49,
      166,
      clip(
        tags.replaceAll("JavaScript", "JS").replaceAll("TypeScript", "TS"),
        26,
      ),
      16,
      dim,
    ) +
    txt(344, 166, created || "Unknown date", 16, dim);
  const key = "grid-repo-" + repo.id;
  save(key, 470, 196, body);
  const dateDescription = created ? "Created " + created : "Unknown date";
  const alt = esc([name, description, tags, dateDescription].join(" · "))
    .replaceAll('"', "&quot;");
  return `  <a href="https://github.com/${owner}/${repo.name}"><img src="assets/${key}.svg" width="410" alt="${alt}"></a>`;
}

for (const mobile of [false, true]) {
  const w = mobile ? 500 : 960,
    suffix = mobile ? "-small" : "";
  const out = (key, h, body) => save("grid-" + key + suffix, w, h, body);
  renderStack(stack, mobile, { title, txt, rect, anim, clip, save });
  out(
    "log",
    recent.length ? 84 + recent.length * (mobile ? 91 : 59) : 121,
    logPanel(mobile),
  );
  out("projects", 70, title(27, 42, "projects", projects.length + " public · latest push first"));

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
          j === bars - 1 ? "#ffd09d" : j < 4 ? "#454066" : "#7c82ba",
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
  stats += seq(langs.length ? 100 : 0, (i) =>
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
  stats += txt(
    lx,
    ly + 269,
    langs.length ? "By code size across all public repos" : "No language data yet",
    16,
    dim,
  );
  out("stats", ly + 295, stats);
  let graph = title(27, 42, "streak", date);
  const pitch = mobile ? 8.4 : 16;
  const levels = ["#302941", "#52476c", "#76658e", "#aba1c9", "#b5efc5"];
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
      "#ffd09d",
    );
  out("activity", bottom + 28, graph);

  let footer =
    txt(27, 42, "$", 24, mint, 700) +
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
        i > blocks * 0.8 ? "#ffd09d" : mint,
      ),
    ),
  );
  footer += anim(
    "reveal",
    1.6,
    txt(mobile ? 309 : 754, 116, "Up to date", mobile ? 16 : 19, "#ffd09d"),
  );
  out("push", 146, footer);
}

const template = fs.readFileSync("README.md", "utf8");
const region = /<!-- featured:start -->[\s\S]*?<!-- featured:end -->/;
if (!region.test(template)) throw Error("Missing featured project markers");
const cards = projects.length
  ? projects.map(card).join("\n")
  : "No public repositories yet.";
const currentCards = new Set(projects.map(repo => "grid-repo-" + repo.id + ".svg"));
for (const file of fs.readdirSync(root)) {
  if (/^grid-repo-\d+\.svg$/.test(file) && !currentCards.has(file)) {
    fs.unlinkSync(root + file);
  }
}
const updated = template.replace(
  region,
  () => `<!-- featured:start -->
<p align="center">
${cards}
</p>
<!-- featured:end -->`,
);
const readme = describe(
  describe(
    updated,
    "stack",
    stack.join(", ") || "No public technologies detected",
  ),
  "log",
  "Latest public commits · " +
    recent.map((e) => e.repo + " · " + e.subject).join(" / "),
);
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
  " originals. Languages by code size across all public repositories: " +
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
