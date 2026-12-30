import fs from "node:fs";

const icons = JSON.parse(
  fs.readFileSync(new URL("icons.json", import.meta.url)),
);
const packages = {
  express: "Express",
  ejs: "EJS",
  bootstrap: "Bootstrap",
  typescript: "TypeScript",
  "@playwright/test": "Playwright",
  playwright: "Playwright",
  nodemon: "Nodemon",
  react: "React",
  "react-native": "React Native",
  next: "Next.js",
  vue: "Vue",
  nuxt: "Nuxt",
  svelte: "Svelte",
  vite: "Vite",
  tailwindcss: "Tailwind",
  "@angular/core": "Angular",
  "@nestjs/core": "NestJS",
  prisma: "Prisma",
  sequelize: "Sequelize",
  mongoose: "MongoDB",
  mongodb: "MongoDB",
  pg: "PostgreSQL",
  mysql2: "MySQL",
  sqlite3: "SQLite",
  "better-sqlite3": "SQLite",
  jest: "Jest",
  vitest: "Vitest",
  electron: "Electron",
  expo: "Expo",
  firebase: "Firebase",
  "@supabase/supabase-js": "Supabase",
};

function inspectFile(path, text, add) {
  if (/package\.json$/i.test(path)) {
    let manifest;
    try {
      manifest = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch {
      console.warn("Skipping invalid JSON:", path);
      return;
    }
    add("Node.js");
    for (const key of [
      "dependencies",
      "devDependencies",
      "peerDependencies",
      "optionalDependencies",
    ]) {
      for (const name of Object.keys(manifest?.[key] ?? {})) {
        if (Object.hasOwn(packages, name)) add(packages[name]);
      }
    }
  }
  if (/\.(cs|fs|vb)proj$/i.test(path)) {
    add(".NET");
    if (/<UseWindowsForms>\s*true/i.test(text)) add("WinForms");
    if (/<UseWPF>\s*true/i.test(text)) add("WPF");
    if (/Microsoft.NET.Sdk.Web/i.test(text)) add("ASP.NET");
    if (/EntityFrameworkCore/i.test(text)) add("EF Core");
  }
  if (/(requirements[^/]*\.txt|pyproject\.toml)$/i.test(path)) {
    add("Python");
    for (const framework of [
      "Django",
      "FastAPI",
      "Flask",
      "PyTorch",
      "Pandas",
      "NumPy",
    ]) {
      const dependency = framework === "PyTorch" ? "torch" : framework;
      if (new RegExp("\\b" + dependency + "\\b", "i").test(text))
        add(framework);
    }
  }
  if (/node:sqlite|Microsoft.Data.Sqlite|sqlite3/i.test(text)) add("SQLite");
  if (/\.(html?|ejs)$/i.test(path)) {
    if (/<html\b/i.test(text)) add("HTML");
    if (/<style\b/i.test(text)) add("CSS");
    if (/bootstrap(?:@|\.min\.|\/dist\/)/i.test(text)) add("Bootstrap");
  }
}

export async function detectStack(repos, languages, api) {
  const used = new Set();
  const add = (name) => used.add(name);
  for (const repo of repos) {
    for (const name of Object.keys(languages.get(repo.name))) add(name);
    const base = "repos/" + repo.full_name + "/git/";
    const tree = await api(
      base +
        "trees/" +
        encodeURIComponent(repo.default_branch) +
        "?recursive=1",
    );
    if (tree.truncated)
      throw Error("Incomplete repository tree for " + repo.name);
    const files = tree.tree.filter(
      (file) =>
        file.type === "blob" &&
        !/(^|\/)(node_modules|vendor|dist|build|bin|obj|artifacts|coverage|\.venv)\//i.test(
          file.path,
        ),
    );
    if (
      files.some((file) => /^\.github\/workflows\/.*\.ya?ml$/.test(file.path))
    )
      add("Actions");
    if (
      files.some((file) =>
        /(^|\/)(Dockerfile|docker-compose\.ya?ml|compose\.ya?ml)$/.test(
          file.path,
        ),
      )
    )
      add("Docker");
    const manifests = files.filter((file) =>
      /(^|\/)(package\.json|[^/]+\.(cs|fs|vb)proj|requirements[^/]*\.txt|pyproject\.toml)$/i.test(
        file.path,
      ),
    );
    const samples = files
      .filter((file) =>
        /(^|\/)(index|app|main|layout|db|database|server)\.(html?|ejs|[cm]?[jt]s)$/i.test(
          file.path,
        ),
      )
      .slice(0, 8);
    for (const file of [...manifests, ...samples]) {
      if (file.size > 512000) continue;
      const blob = await api(base + "blobs/" + file.sha);
      inspectFile(
        file.path,
        Buffer.from(blob.content, "base64").toString("utf8"),
        add,
      );
    }
  }
  if (repos.length) add("Git");
  const order = new Map(
    Object.keys(icons).map((label, index) => [label, index]),
  );
  return [...used].sort(
    (a, b) =>
      (order.get(a) ?? 999) - (order.get(b) ?? 999) || a.localeCompare(b),
  );
}

export function renderStack(
  names,
  mobile,
  { title, txt, rect, anim, clip, save },
) {
  const width = mobile ? 500 : 960;
  const columns = mobile ? 4 : names.length > 12 ? 8 : 6;
  const cell = (width - 44) / columns;
  let body = title(27, 42, "stack", "ls ~/stack");
  if (!names.length) body += txt(27, 100, "No public technologies detected");
  names.forEach((name, i) => {
    const x = 22 + (i % columns) * cell;
    const y = 65 + Math.floor(i / columns) * 103;
    const center = x + cell / 2;
    const { path, color, initials } = icons[name] ?? {};
    const icon = path
      ? `<path fill="${color}" transform="translate(${center - 18} ${y + 14}) scale(1.5)" d="${path}"/>`
      : txt(0, y + 46, initials ?? clip(name, 3), 27, color ?? "#ff8585", 700);
    const label = clip(name, mobile ? 13 : 16);
    const size = Math.min(
      mobile ? 15 : 17,
      Math.floor((cell - 18) / (0.63 * label.length)),
    );
    const centered = (content) =>
      `<g text-anchor="middle" transform="translate(${center} 0)">${content}</g>`;
    const tile =
      rect(x + 4, y, cell - 8, 94, "#211015", 10) +
      (path ? icon : centered(icon)) +
      centered(txt(0, y + 76, label, size, "#fff3ee", 700));
    body += anim("flip", i * Math.min(0.115, 2 / names.length), tile);
  });
  save(
    "grid-stack" + (mobile ? "-small" : ""),
    width,
    79 + Math.max(1, Math.ceil(names.length / columns)) * 103,
    body,
  );
}
